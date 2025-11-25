import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert';
import request from 'supertest';
import { connectToMongoDB, disconnectFromMongoDB } from '../db/mongo.js';
import User from '../models/User.js';
import Conversation from '../models/Conversation.js';
import ConversationMessage from '../models/ConversationMessage.js';
import app from '../app.js';

/**
 * Studio Webhook Human Mode Tests
 * 
 * Tests the /studio/bot-webhook endpoint behavior when users are in:
 * - BOT mode (normal state machine behavior)
 * - HUMAN mode (routed to conversation, not bot)
 * 
 * Verifies:
 * - Response JSON contract
 * - Message routing
 * - Conversation updates
 * - State machine bypassing in human mode
 */

// Helper to create authenticated Studio webhook request
const studioSecret = process.env.STUDIO_WEBHOOK_SECRET || null;
function studioWebhookRequest() {
  const req = request(app).post('/studio/bot-webhook');
  // Only set header if secret is configured (to match middleware logic)
  if (studioSecret) {
    return req.set('X-Studio-Secret', studioSecret);
  }
  return req;
}

describe('Studio Webhook - Human Mode Behavior', () => {
  const testPhone = '972557700847';
  const testPhone2 = '972557700848';

  before(async () => {
    await connectToMongoDB();
  });

  after(async () => {
    // Clean up test data
    await User.deleteMany({ phone: { $in: [testPhone, testPhone2] } });
    await Conversation.deleteMany({ userPhone: { $in: [testPhone, testPhone2] } });
    await ConversationMessage.deleteMany({});
    await disconnectFromMongoDB();
  });

  beforeEach(async () => {
    // Clean up before each test
    await User.deleteMany({ phone: { $in: [testPhone, testPhone2] } });
    await Conversation.deleteMany({ userPhone: { $in: [testPhone, testPhone2] } });
    await ConversationMessage.deleteMany({});
  });

  describe('Response JSON Contract', () => {
    it('should always return correct JSON shape regardless of mode', async () => {
      // Create user in bot mode
      await User.create({
        phone: testPhone,
        language: 'he',
        mode: 'bot',
        state: 'idle'
      });

      const response = await studioWebhookRequest()
        .send({
          From: `whatsapp:+${testPhone}`,
          Body: 'Hello'
        })
        .expect('Content-Type', /json/)
        .expect(200);

      // Verify exact contract
      assert.ok('handoff' in response.body, 'handoff field must exist');
      assert.ok('reply' in response.body, 'reply field must exist');
      assert.ok('handoff_message' in response.body, 'handoff_message field must exist');

      // Verify types
      assert.strictEqual(typeof response.body.handoff, 'boolean', 'handoff must be boolean');
      assert.strictEqual(typeof response.body.reply, 'string', 'reply must be string');
      assert.ok(
        typeof response.body.handoff_message === 'string' || response.body.handoff_message === null,
        'handoff_message must be string or null'
      );

      // Should have only these 3 fields
      const keys = Object.keys(response.body);
      assert.strictEqual(keys.length, 3, 'Should have exactly 3 fields');
    });

    it('should return correct contract for human mode', async () => {
      // Create user in human mode with open conversation
      const user = await User.create({
        phone: testPhone,
        language: 'he',
        mode: 'human',
        state: 'awaiting_part_for_new_car',
        lastPlate: '12345678',
        lastVehicle: { make: 'Toyota', model: 'Corolla', year: '2020' }
      });

      await Conversation.create({
        userId: user._id,
        userPhone: testPhone,
        status: 'open',
        plate: '12345678',
        vehicle: { make: 'Toyota', model: 'Corolla', year: '2020' }
      });

      const response = await studioWebhookRequest()
        .send({
          From: `whatsapp:+${testPhone}`,
          Body: 'I need more info'
        })
        .expect('Content-Type', /json/)
        .expect(200);

      // Verify contract
      assert.strictEqual(typeof response.body.handoff, 'boolean');
      assert.strictEqual(typeof response.body.reply, 'string');
      assert.ok(
        typeof response.body.handoff_message === 'string' || response.body.handoff_message === null
      );

      // Should have exactly 3 fields
      const keys = Object.keys(response.body);
      assert.strictEqual(keys.length, 3);
    });
  });

  describe('BOT Mode Behavior (Smoke Test)', () => {
    it('should use state machine when user is in bot mode', async () => {
      // Create user in bot mode, awaiting plate
      await User.create({
        phone: testPhone,
        language: 'he',
        mode: 'bot',
        state: 'awaiting_plate'
      });

      const response = await studioWebhookRequest()
        .send({
          From: `whatsapp:+${testPhone}`,
          Body: 'test message'
        })
        .expect('Content-Type', /json/)
        .expect(200);

      // Verify bot responded (handoff false for normal bot interactions)
      assert.strictEqual(typeof response.body.handoff, 'boolean');
      assert.ok(response.body.reply.length > 0, 'Bot should provide a reply');
      assert.strictEqual(response.body.handoff_message, null);

      // Verify user still in bot mode
      const user = await User.findOne({ phone: testPhone });
      assert.strictEqual(user.mode, 'bot');
    });

    it('should transition states in bot mode', async () => {
      // Create user in idle state
      await User.create({
        phone: testPhone,
        language: 'he',
        mode: 'bot',
        state: 'idle'
      });

      const response = await studioWebhookRequest()
        .send({
          From: `whatsapp:+${testPhone}`,
          Body: 'Hi'
        })
        .expect(200);

      // Bot should respond and change state
      const user = await User.findOne({ phone: testPhone });
      
      // State should have changed from idle to awaiting_plate or menu_for_saved_car
      assert.ok(
        user.state === 'awaiting_plate' || user.state === 'menu_for_saved_car',
        'State should change from idle'
      );
      assert.strictEqual(user.mode, 'bot', 'Should remain in bot mode');
    });
  });

  describe('HUMAN Mode Behavior', () => {
    it('should bypass state machine when user is in human mode', async () => {
      const user = await User.create({
        phone: testPhone,
        language: 'he',
        mode: 'human',
        state: 'awaiting_part_for_new_car',
        lastPlate: '12345678',
        lastVehicle: { make: 'Toyota', model: 'Corolla' }
      });

      const conversation = await Conversation.create({
        userId: user._id,
        userPhone: testPhone,
        status: 'open',
        plate: '12345678',
        vehicle: { make: 'Toyota', model: 'Corolla' },
        unreadCount: 0
      });

      const messageText = 'I need a filter for my car';

      const response = await studioWebhookRequest()
        .send({
          From: `whatsapp:+${testPhone}`,
          Body: messageText
        })
        .expect('Content-Type', /json/)
        .expect(200);

      // Verify response contract
      assert.strictEqual(typeof response.body.handoff, 'boolean');
      assert.strictEqual(typeof response.body.reply, 'string');

      // Verify user state did NOT change (bot didn't process it)
      const updatedUser = await User.findOne({ phone: testPhone });
      assert.strictEqual(updatedUser.state, 'awaiting_part_for_new_car', 'State should not change');
      assert.strictEqual(updatedUser.mode, 'human', 'Should remain in human mode');

      // Verify ConversationMessage was created
      const messages = await ConversationMessage.find({ conversationId: conversation._id });
      assert.strictEqual(messages.length, 1, 'Should create one message');
      assert.strictEqual(messages[0].direction, 'inbound');
      assert.strictEqual(messages[0].text, messageText);
      assert.strictEqual(messages[0].userId.toString(), user._id.toString());

      // Verify Conversation was updated
      const updatedConvo = await Conversation.findById(conversation._id);
      assert.ok(updatedConvo.lastMessageAt > conversation.lastMessageAt, 'lastMessageAt should update');
      assert.strictEqual(updatedConvo.lastMessagePreview, messageText);
      assert.strictEqual(updatedConvo.unreadCount, 1, 'unreadCount should increment');
    });

    it('should create conversation if missing when in human mode', async () => {
      const user = await User.create({
        phone: testPhone,
        language: 'he',
        mode: 'human',
        state: 'awaiting_part_for_saved_car',
        lastPlate: '12345678',
        lastVehicle: { make: 'Honda', model: 'Civic' }
      });

      const messageText = 'Hello agent';

      const response = await studioWebhookRequest()
        .send({
          From: `whatsapp:+${testPhone}`,
          Body: messageText
        })
        .expect(200);

      // Verify response
      assert.strictEqual(typeof response.body.handoff, 'boolean');
      assert.strictEqual(typeof response.body.reply, 'string');

      // Verify conversation was created
      const conversations = await Conversation.find({ userPhone: testPhone });
      assert.strictEqual(conversations.length, 1, 'Should create conversation');
      assert.strictEqual(conversations[0].status, 'open');
      assert.strictEqual(conversations[0].userPhone, testPhone);
      assert.strictEqual(conversations[0].plate, '12345678');

      // Verify message was created
      const messages = await ConversationMessage.find({ conversationId: conversations[0]._id });
      assert.strictEqual(messages.length, 1);
      assert.strictEqual(messages[0].text, messageText);
    });

    it('should handle multiple messages in human mode', async () => {
      const user = await User.create({
        phone: testPhone,
        language: 'he',
        mode: 'human',
        state: 'idle',
        lastPlate: '87654321'
      });

      const conversation = await Conversation.create({
        userId: user._id,
        userPhone: testPhone,
        status: 'open',
        unreadCount: 0
      });

      // Send first message
      await studioWebhookRequest()
        .send({
          From: `whatsapp:+${testPhone}`,
          Body: 'First message'
        })
        .expect(200);

      // Send second message
      await studioWebhookRequest()
        .send({
          From: `whatsapp:+${testPhone}`,
          Body: 'Second message'
        })
        .expect(200);

      // Verify both messages created
      const messages = await ConversationMessage.find({ conversationId: conversation._id })
        .sort({ createdAt: 1 });
      
      assert.strictEqual(messages.length, 2);
      assert.strictEqual(messages[0].text, 'First message');
      assert.strictEqual(messages[1].text, 'Second message');

      // Verify conversation updated
      const updatedConvo = await Conversation.findById(conversation._id);
      assert.strictEqual(updatedConvo.lastMessagePreview, 'Second message');
      assert.strictEqual(updatedConvo.unreadCount, 2);
    });

    it('should not trigger vehicle lookup in human mode', async () => {
      const user = await User.create({
        phone: testPhone,
        language: 'he',
        mode: 'human',
        state: 'awaiting_plate',
        lastPlate: null
      });

      await Conversation.create({
        userId: user._id,
        userPhone: testPhone,
        status: 'open'
      });

      // Send what looks like a plate number
      const response = await studioWebhookRequest()
        .send({
          From: `whatsapp:+${testPhone}`,
          Body: '12345678'
        })
        .expect(200);

      // Verify user still has no vehicle (vehicle lookup was not performed)
      const updatedUser = await User.findOne({ phone: testPhone });
      assert.strictEqual(updatedUser.lastPlate, null, 'Should not lookup vehicle');
      assert.strictEqual(updatedUser.lastVehicle, null, 'Should not set vehicle');
      assert.strictEqual(updatedUser.state, 'awaiting_plate', 'State should not change');
      assert.strictEqual(updatedUser.mode, 'human', 'Should remain in human mode');
    });
  });

  describe('Reset Command ("חדש" / "New")', () => {
    it('should reset user from human mode to bot mode with "חדש"', async () => {
      const user = await User.create({
        phone: testPhone,
        language: 'he',
        mode: 'human',
        state: 'awaiting_part_for_saved_car',
        lastPlate: '12345678',
        lastVehicle: { make: 'Toyota', model: 'Corolla' }
      });

      await Conversation.create({
        userId: user._id,
        userPhone: testPhone,
        status: 'open'
      });

      const response = await studioWebhookRequest()
        .send({
          From: `whatsapp:+${testPhone}`,
          Body: 'חדש'
        })
        .expect(200);

      // Verify response
      assert.strictEqual(response.body.handoff, false, 'Should not handoff after reset');
      assert.ok(response.body.reply.length > 0, 'Should return welcome message');

      // Verify user was reset
      const resetUser = await User.findOne({ phone: testPhone });
      assert.strictEqual(resetUser.mode, 'bot', 'Mode should be reset to bot');
      assert.strictEqual(resetUser.state, 'idle', 'State should be reset to idle');
      assert.strictEqual(resetUser.lastPlate, null, 'lastPlate should be cleared');
      assert.strictEqual(resetUser.lastVehicle, null, 'lastVehicle should be cleared');
    });

    it('should reset user from human mode to bot mode with "New"', async () => {
      const user = await User.create({
        phone: testPhone,
        language: 'en',
        mode: 'human',
        state: 'awaiting_part_for_new_car',
        lastPlate: '87654321',
        lastVehicle: { make: 'Honda', model: 'Civic' }
      });

      const response = await studioWebhookRequest()
        .send({
          From: `whatsapp:+${testPhone}`,
          Body: 'New'
        })
        .expect(200);

      assert.strictEqual(response.body.handoff, false);
      assert.ok(response.body.reply.length > 0);

      const resetUser = await User.findOne({ phone: testPhone });
      assert.strictEqual(resetUser.mode, 'bot');
      assert.strictEqual(resetUser.state, 'idle');
      assert.strictEqual(resetUser.lastPlate, null);
      assert.strictEqual(resetUser.lastVehicle, null);
    });

    it('should be case-insensitive for "new" command', async () => {
      const user = await User.create({
        phone: testPhone,
        language: 'en',
        mode: 'human',
        state: 'menu_for_saved_car',
        lastPlate: '11111111'
      });

      const response = await studioWebhookRequest()
        .send({
          From: `whatsapp:+${testPhone}`,
          Body: 'NEW'
        })
        .expect(200);

      const resetUser = await User.findOne({ phone: testPhone });
      assert.strictEqual(resetUser.mode, 'bot');
      assert.strictEqual(resetUser.state, 'idle');
    });

    it('should reset from bot mode as well', async () => {
      await User.create({
        phone: testPhone,
        language: 'he',
        mode: 'bot',
        state: 'awaiting_part_for_saved_car',
        lastPlate: '22222222',
        lastVehicle: { make: 'Mazda', model: '3' }
      });

      const response = await studioWebhookRequest()
        .send({
          From: `whatsapp:+${testPhone}`,
          Body: 'חדש'
        })
        .expect(200);

      const resetUser = await User.findOne({ phone: testPhone });
      assert.strictEqual(resetUser.mode, 'bot');
      assert.strictEqual(resetUser.state, 'idle');
      assert.strictEqual(resetUser.lastPlate, null);
      assert.strictEqual(resetUser.lastVehicle, null);
    });
  });

  describe('Error Handling', () => {
    it('should handle missing From field gracefully', async () => {
      const response = await studioWebhookRequest()
        .send({
          Body: 'Hello'
        })
        .expect(200);

      // Should return safe fallback
      assert.strictEqual(typeof response.body.handoff, 'boolean');
      assert.strictEqual(typeof response.body.reply, 'string');
      assert.ok(response.body.reply.length > 0, 'Should provide error message');
    });

    it('should handle missing Body field gracefully', async () => {
      await User.create({
        phone: testPhone,
        mode: 'bot',
        state: 'idle'
      });

      const response = await studioWebhookRequest()
        .send({
          From: `whatsapp:+${testPhone}`
        })
        .expect(200);

      assert.strictEqual(typeof response.body.handoff, 'boolean');
      assert.strictEqual(typeof response.body.reply, 'string');
    });
  });
});
