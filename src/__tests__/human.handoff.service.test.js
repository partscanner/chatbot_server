import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert';
import { connectToMongoDB, disconnectFromMongoDB } from '../db/mongo.js';
import User from '../models/User.js';
import Conversation from '../models/Conversation.js';
import ConversationMessage from '../models/ConversationMessage.js';
import { createHandoffConversation, handleHumanModeMessage } from '../services/human.handoff.service.js';

/**
 * Human Handoff Service Tests
 * 
 * Tests the service layer functions for:
 * - Creating handoff conversations when bot hands off to human
 * - Handling messages when user is in human mode
 * - Conversation and message creation/updates
 */

describe('Human Handoff Service', () => {
  const testPhone = '972557700850';
  let testUser;

  before(async () => {
    await connectToMongoDB();
  });

  after(async () => {
    // Clean up
    await User.deleteMany({ phone: testPhone });
    await Conversation.deleteMany({ userPhone: testPhone });
    await ConversationMessage.deleteMany({});
    await disconnectFromMongoDB();
  });

  beforeEach(async () => {
    // Clean up before each test
    await User.deleteMany({ phone: testPhone });
    await Conversation.deleteMany({ userPhone: testPhone });
    await ConversationMessage.deleteMany({});

    // Create fresh test user
    testUser = await User.create({
      phone: testPhone,
      language: 'he',
      mode: 'bot',
      state: 'awaiting_part_for_new_car',
      lastPlate: '12345678',
      lastVehicle: {
        make: 'Toyota',
        model: 'Corolla',
        year: '2020',
        color: 'White'
      }
    });
  });

  describe('createHandoffConversation', () => {
    it('should create new conversation when none exists', async () => {
      const partDescription = 'Front bumper';
      const agentSummary = '🔔 לקוח מחפש חלק: "Front bumper"';

      const result = await createHandoffConversation(testUser, partDescription, agentSummary);

      // Verify conversation created
      assert.ok(result.conversation, 'Should return conversation');
      assert.ok(result.message, 'Should return message');

      const conversation = result.conversation;
      assert.strictEqual(conversation.userId.toString(), testUser._id.toString());
      assert.strictEqual(conversation.userPhone, testPhone);
      assert.strictEqual(conversation.status, 'open');
      assert.strictEqual(conversation.plate, '12345678');
      assert.strictEqual(conversation.vehicle.make, 'Toyota');
      assert.strictEqual(conversation.vehicle.model, 'Corolla');
      assert.strictEqual(conversation.partDescription, partDescription);
      assert.strictEqual(conversation.unreadCount, 1);

      // Verify message created
      const message = result.message;
      assert.strictEqual(message.conversationId.toString(), conversation._id.toString());
      assert.strictEqual(message.direction, 'inbound');
      assert.strictEqual(message.text, partDescription);
      assert.strictEqual(message.userId.toString(), testUser._id.toString());

      // Verify user mode changed
      const updatedUser = await User.findById(testUser._id);
      assert.strictEqual(updatedUser.mode, 'human');
    });

    it('should update existing open conversation', async () => {
      // Create existing conversation
      const existingConvo = await Conversation.create({
        userId: testUser._id,
        userPhone: testPhone,
        status: 'open',
        plate: '87654321',
        unreadCount: 2
      });

      const partDescription = 'Rear light';
      const agentSummary = '🔔 לקוח מחפש חלק: "Rear light"';

      const result = await createHandoffConversation(testUser, partDescription, agentSummary);

      // Should use existing conversation
      assert.strictEqual(result.conversation._id.toString(), existingConvo._id.toString());

      // Verify updates
      const updatedConvo = await Conversation.findById(existingConvo._id);
      assert.strictEqual(updatedConvo.unreadCount, 3, 'Should increment unread');
      assert.ok(updatedConvo.lastMessageAt > existingConvo.lastMessageAt);
      assert.strictEqual(updatedConvo.lastMessagePreview.includes('Rear light'), true);
      
      // Should update context if available
      assert.strictEqual(updatedConvo.plate, '12345678', 'Should update plate from user');
      assert.strictEqual(updatedConvo.vehicle.make, 'Toyota', 'Should update vehicle from user');
    });

    it('should create message for the handoff trigger', async () => {
      const partDescription = 'Engine filter';
      const agentSummary = '🔔 לקוח מחפש חלק: "Engine filter"';

      await createHandoffConversation(testUser, partDescription, agentSummary);

      // Find the message
      const messages = await ConversationMessage.find({ userId: testUser._id });
      assert.strictEqual(messages.length, 1);
      
      const msg = messages[0];
      assert.strictEqual(msg.direction, 'inbound');
      assert.strictEqual(msg.text, partDescription);
      assert.strictEqual(msg.userId.toString(), testUser._id.toString());
      assert.strictEqual(msg.agentId, null, 'Should not have agentId for inbound');
    });

    it('should set user mode to human', async () => {
      assert.strictEqual(testUser.mode, 'bot', 'Should start in bot mode');

      await createHandoffConversation(testUser, 'Test part', 'Test summary');

      const updatedUser = await User.findById(testUser._id);
      assert.strictEqual(updatedUser.mode, 'human', 'Should switch to human mode');
    });

    it('should handle user without vehicle context', async () => {
      // Create user without vehicle
      const userNoVehicle = await User.create({
        phone: '972557700851',
        language: 'he',
        mode: 'bot',
        state: 'idle'
      });

      try {
        const result = await createHandoffConversation(userNoVehicle, 'Part request', 'Summary');

        // Should still create conversation
        assert.ok(result.conversation);
        assert.strictEqual(result.conversation.plate, null);
        assert.strictEqual(result.conversation.vehicle, null);
      } finally {
        await User.deleteOne({ _id: userNoVehicle._id });
        await Conversation.deleteMany({ userId: userNoVehicle._id });
      }
    });

    it('should populate conversation context from user', async () => {
      const result = await createHandoffConversation(testUser, 'Side mirror', 'Summary');

      const conversation = result.conversation;
      assert.strictEqual(conversation.plate, testUser.lastPlate);
      assert.deepStrictEqual(conversation.vehicle, testUser.lastVehicle);
    });
  });

  describe('handleHumanModeMessage', () => {
    let conversation;

    beforeEach(async () => {
      // Set user to human mode
      testUser.mode = 'human';
      await testUser.save();

      // Create open conversation
      conversation = await Conversation.create({
        userId: testUser._id,
        userPhone: testPhone,
        status: 'open',
        plate: '12345678',
        unreadCount: 0
      });
    });

    it('should create inbound message', async () => {
      const messageText = 'I need more details';

      const result = await handleHumanModeMessage(testUser, messageText);

      // Verify response
      assert.strictEqual(typeof result.reply, 'string');
      assert.strictEqual(typeof result.handoff, 'boolean');

      // Verify message created
      const messages = await ConversationMessage.find({ conversationId: conversation._id });
      assert.strictEqual(messages.length, 1);
      assert.strictEqual(messages[0].direction, 'inbound');
      assert.strictEqual(messages[0].text, messageText);
      assert.strictEqual(messages[0].userId.toString(), testUser._id.toString());
    });

    it('should update conversation lastMessageAt', async () => {
      const originalTime = conversation.lastMessageAt;

      // Wait a tiny bit to ensure time difference
      await new Promise(resolve => setTimeout(resolve, 10));

      await handleHumanModeMessage(testUser, 'Update test');

      const updatedConvo = await Conversation.findById(conversation._id);
      assert.ok(updatedConvo.lastMessageAt > originalTime, 'lastMessageAt should update');
    });

    it('should update conversation lastMessagePreview', async () => {
      const messageText = 'This is the preview text';

      await handleHumanModeMessage(testUser, messageText);

      const updatedConvo = await Conversation.findById(conversation._id);
      assert.strictEqual(updatedConvo.lastMessagePreview, messageText);
    });

    it('should increment unreadCount', async () => {
      assert.strictEqual(conversation.unreadCount, 0);

      await handleHumanModeMessage(testUser, 'First message');
      await handleHumanModeMessage(testUser, 'Second message');

      const updatedConvo = await Conversation.findById(conversation._id);
      assert.strictEqual(updatedConvo.unreadCount, 2);
    });

    it('should create conversation if missing', async () => {
      // Delete the conversation
      await Conversation.deleteOne({ _id: conversation._id });

      const result = await handleHumanModeMessage(testUser, 'Create convo test');

      // Should create new conversation
      const convos = await Conversation.find({ userPhone: testPhone });
      assert.strictEqual(convos.length, 1);
      assert.strictEqual(convos[0].status, 'open');

      // Should create message in new conversation
      const messages = await ConversationMessage.find({ conversationId: convos[0]._id });
      assert.strictEqual(messages.length, 1);
    });

    it('should handle multiple consecutive messages', async () => {
      await handleHumanModeMessage(testUser, 'Message 1');
      await handleHumanModeMessage(testUser, 'Message 2');
      await handleHumanModeMessage(testUser, 'Message 3');

      const messages = await ConversationMessage.find({ conversationId: conversation._id })
        .sort({ createdAt: 1 });

      assert.strictEqual(messages.length, 3);
      assert.strictEqual(messages[0].text, 'Message 1');
      assert.strictEqual(messages[1].text, 'Message 2');
      assert.strictEqual(messages[2].text, 'Message 3');

      const updatedConvo = await Conversation.findById(conversation._id);
      assert.strictEqual(updatedConvo.unreadCount, 3);
      assert.strictEqual(updatedConvo.lastMessagePreview, 'Message 3');
    });

    it('should return valid Studio response format', async () => {
      const result = await handleHumanModeMessage(testUser, 'Test message');

      // Verify Studio contract
      assert.ok('reply' in result);
      assert.ok('handoff' in result);
      assert.ok('handoff_message' in result);

      assert.strictEqual(typeof result.reply, 'string');
      assert.strictEqual(typeof result.handoff, 'boolean');
      assert.ok(
        typeof result.handoff_message === 'string' || result.handoff_message === null
      );
    });

    it('should not change user state', async () => {
      const originalState = testUser.state;

      await handleHumanModeMessage(testUser, 'State test');

      const updatedUser = await User.findById(testUser._id);
      assert.strictEqual(updatedUser.state, originalState, 'State should not change');
      assert.strictEqual(updatedUser.mode, 'human', 'Mode should remain human');
    });
  });

  describe('Error Handling', () => {
    it('should handle errors gracefully in createHandoffConversation', async () => {
      // Try with invalid user (missing _id)
      const invalidUser = { phone: '000000000' };

      try {
        await createHandoffConversation(invalidUser, 'Test', 'Test');
        assert.fail('Should have thrown an error');
      } catch (error) {
        assert.ok(error, 'Should throw error for invalid user');
      }
    });

    it('should handle errors gracefully in handleHumanModeMessage', async () => {
      // Try with invalid user
      const invalidUser = { phone: '000000000' };

      const result = await handleHumanModeMessage(invalidUser, 'Test');

      // Should return safe fallback
      assert.ok('reply' in result);
      assert.ok('handoff' in result);
      assert.strictEqual(typeof result.handoff, 'boolean');
    });
  });
});

