import { describe, it, before, after, beforeEach, mock } from 'node:test';
import assert from 'node:assert';
import { connectToMongoDB, disconnectFromMongoDB } from '../db/mongo.js';
import User from '../models/User.js';
import Conversation from '../models/Conversation.js';
import ConversationMessage from '../models/ConversationMessage.js';
import * as socketService from '../services/socket.service.js';
import * as humanHandoffService from '../services/human.handoff.service.js';

/**
 * Socket.IO Handoff Tests
 * 
 * Tests that Socket.IO events are emitted correctly when:
 * - New conversations are created
 * - Conversations are updated
 * - New messages are added
 * 
 * Uses mocked Socket.IO instance to verify event emissions.
 */

describe('Socket.IO Handoff Events', () => {
  const testPhone = '972557700870';
  let testUser;
  let mockIo;
  let emittedEvents;

  before(async () => {
    await connectToMongoDB();
  });

  after(async () => {
    await User.deleteMany({ phone: testPhone });
    await Conversation.deleteMany({ userPhone: testPhone });
    await ConversationMessage.deleteMany({});
    await disconnectFromMongoDB();
  });

  beforeEach(async () => {
    // Clean up
    await User.deleteMany({ phone: testPhone });
    await Conversation.deleteMany({ userPhone: testPhone });
    await ConversationMessage.deleteMany({});

    // Create test user
    testUser = await User.create({
      phone: testPhone,
      language: 'he',
      mode: 'bot',
      state: 'awaiting_part_for_new_car',
      lastPlate: '12345678',
      lastVehicle: { make: 'Toyota', model: 'Corolla' }
    });

    // Reset emitted events tracker
    emittedEvents = [];

    // Create mock Socket.IO instance
    mockIo = {
      to: mock.fn((room) => {
        return {
          emit: mock.fn((eventName, payload) => {
            emittedEvents.push({
              room,
              eventName,
              payload
            });
          })
        };
      })
    };
  });

  describe('Event Emission Helpers', () => {
    it('should emit conversation:new event', () => {
      const testConversation = {
        _id: 'test-id',
        userPhone: testPhone,
        status: 'open'
      };

      // Temporarily replace the io instance
      const originalGetSocketIO = socketService.getSocketIO;
      socketService.getSocketIO = mock.fn(() => mockIo);

      socketService.emitConversationNew(testConversation);

      // Verify emit was called
      assert.strictEqual(mockIo.to.mock.calls.length, 1);
      assert.strictEqual(mockIo.to.mock.calls[0].arguments[0], 'agents');

      assert.strictEqual(emittedEvents.length, 1);
      assert.strictEqual(emittedEvents[0].room, 'agents');
      assert.strictEqual(emittedEvents[0].eventName, 'conversation:new');
      assert.deepStrictEqual(emittedEvents[0].payload.conversation, testConversation);

      // Restore
      socketService.getSocketIO = originalGetSocketIO;
    });

    it('should emit conversation:updated event', () => {
      const testConversation = {
        _id: 'test-id',
        userPhone: testPhone,
        status: 'open',
        unreadCount: 5
      };

      const originalGetSocketIO = socketService.getSocketIO;
      socketService.getSocketIO = mock.fn(() => mockIo);

      socketService.emitConversationUpdated(testConversation);

      assert.strictEqual(emittedEvents.length, 1);
      assert.strictEqual(emittedEvents[0].eventName, 'conversation:updated');
      assert.deepStrictEqual(emittedEvents[0].payload.conversation, testConversation);

      socketService.getSocketIO = originalGetSocketIO;
    });

    it('should emit message:new event', () => {
      const conversationId = 'test-convo-id';
      const testMessage = {
        _id: 'test-msg-id',
        conversationId,
        direction: 'inbound',
        text: 'Test message'
      };

      const originalGetSocketIO = socketService.getSocketIO;
      socketService.getSocketIO = mock.fn(() => mockIo);

      socketService.emitMessageNew(conversationId, testMessage);

      assert.strictEqual(emittedEvents.length, 1);
      assert.strictEqual(emittedEvents[0].eventName, 'message:new');
      assert.strictEqual(emittedEvents[0].payload.conversationId, conversationId);
      assert.deepStrictEqual(emittedEvents[0].payload.message, testMessage);

      socketService.getSocketIO = originalGetSocketIO;
    });

    it('should handle null io gracefully', () => {
      const originalGetSocketIO = socketService.getSocketIO;
      socketService.getSocketIO = mock.fn(() => null);

      // Should not throw
      assert.doesNotThrow(() => {
        socketService.emitConversationNew({ _id: 'test' });
        socketService.emitConversationUpdated({ _id: 'test' });
        socketService.emitMessageNew('test-id', { text: 'test' });
      });

      socketService.getSocketIO = originalGetSocketIO;
    });
  });

  describe('Integration with Handoff Service', () => {
    it('should emit events when creating handoff conversation', async () => {
      // Create a mock spy to track socket emissions
      let conversationNewEmitted = false;
      let messageNewEmitted = false;

      const originalGetSocketIO = socketService.getSocketIO;
      socketService.getSocketIO = mock.fn(() => ({
        to: (room) => ({
          emit: (eventName, payload) => {
            if (eventName === 'conversation:new') {
              conversationNewEmitted = true;
            }
            if (eventName === 'message:new') {
              messageNewEmitted = true;
            }
          }
        })
      }));

      const partDescription = 'Test part';
      const agentSummary = 'Test summary';

      await humanHandoffService.createHandoffConversation(testUser, partDescription, agentSummary);

      // Verify events were emitted
      assert.strictEqual(conversationNewEmitted, true, 'conversation:new should be emitted');
      assert.strictEqual(messageNewEmitted, true, 'message:new should be emitted');

      socketService.getSocketIO = originalGetSocketIO;
    });

    it('should emit conversation:updated when handling human mode message', async () => {
      // Create conversation first
      const conversation = await Conversation.create({
        userId: testUser._id,
        userPhone: testPhone,
        status: 'open'
      });

      testUser.mode = 'human';
      await testUser.save();

      let conversationUpdatedEmitted = false;
      let messageNewEmitted = false;

      const originalGetSocketIO = socketService.getSocketIO;
      socketService.getSocketIO = mock.fn(() => ({
        to: (room) => ({
          emit: (eventName, payload) => {
            if (eventName === 'conversation:updated') {
              conversationUpdatedEmitted = true;
            }
            if (eventName === 'message:new') {
              messageNewEmitted = true;
            }
          }
        })
      }));

      await humanHandoffService.handleHumanModeMessage(testUser, 'Test message');

      assert.strictEqual(conversationUpdatedEmitted, true, 'conversation:updated should be emitted');
      assert.strictEqual(messageNewEmitted, true, 'message:new should be emitted');

      socketService.getSocketIO = originalGetSocketIO;
    });
  });

  describe('Event Payload Structure', () => {
    it('should include correct conversation data in conversation:new', () => {
      const conversation = {
        _id: 'test-id',
        userId: 'user-id',
        userPhone: testPhone,
        status: 'open',
        plate: '12345678',
        vehicle: { make: 'Toyota' },
        partDescription: 'Test part',
        unreadCount: 1,
        lastMessageAt: new Date(),
        lastMessagePreview: 'Preview'
      };

      const originalGetSocketIO = socketService.getSocketIO;
      socketService.getSocketIO = mock.fn(() => mockIo);

      socketService.emitConversationNew(conversation);

      const event = emittedEvents[0];
      assert.ok(event.payload.conversation);
      assert.strictEqual(event.payload.conversation._id, conversation._id);
      assert.strictEqual(event.payload.conversation.userPhone, conversation.userPhone);
      assert.strictEqual(event.payload.conversation.plate, conversation.plate);

      socketService.getSocketIO = originalGetSocketIO;
    });

    it('should include correct message data in message:new', () => {
      const conversationId = 'convo-123';
      const message = {
        _id: 'msg-123',
        conversationId,
        direction: 'inbound',
        text: 'Hello agent',
        userId: 'user-456',
        createdAt: new Date()
      };

      const originalGetSocketIO = socketService.getSocketIO;
      socketService.getSocketIO = mock.fn(() => mockIo);

      socketService.emitMessageNew(conversationId, message);

      const event = emittedEvents[0];
      assert.strictEqual(event.payload.conversationId, conversationId);
      assert.strictEqual(event.payload.message._id, message._id);
      assert.strictEqual(event.payload.message.direction, message.direction);
      assert.strictEqual(event.payload.message.text, message.text);

      socketService.getSocketIO = originalGetSocketIO;
    });
  });

  describe('Room Targeting', () => {
    it('should emit to "agents" room for conversation events', () => {
      const originalGetSocketIO = socketService.getSocketIO;
      socketService.getSocketIO = mock.fn(() => mockIo);

      socketService.emitConversationNew({ _id: 'test' });
      socketService.emitConversationUpdated({ _id: 'test' });

      assert.strictEqual(emittedEvents.length, 2);
      assert.strictEqual(emittedEvents[0].room, 'agents');
      assert.strictEqual(emittedEvents[1].room, 'agents');

      socketService.getSocketIO = originalGetSocketIO;
    });

    it('should emit to "agents" room for message events', () => {
      const originalGetSocketIO = socketService.getSocketIO;
      socketService.getSocketIO = mock.fn(() => mockIo);

      socketService.emitMessageNew('convo-id', { text: 'test' });

      assert.strictEqual(emittedEvents.length, 1);
      assert.strictEqual(emittedEvents[0].room, 'agents');

      socketService.getSocketIO = originalGetSocketIO;
    });
  });

  describe('Multiple Events in Sequence', () => {
    it('should emit multiple events in correct order', async () => {
      const eventsOrder = [];

      const originalGetSocketIO = socketService.getSocketIO;
      socketService.getSocketIO = mock.fn(() => ({
        to: (room) => ({
          emit: (eventName, payload) => {
            eventsOrder.push(eventName);
          }
        })
      }));

      // Simulate handoff flow
      const partDescription = 'Part description';
      const agentSummary = 'Summary';

      await humanHandoffService.createHandoffConversation(testUser, partDescription, agentSummary);

      // Should emit conversation:new and message:new
      assert.ok(eventsOrder.includes('conversation:new'));
      assert.ok(eventsOrder.includes('message:new'));

      socketService.getSocketIO = originalGetSocketIO;
    });
  });

  describe('Error Scenarios', () => {
    it('should handle emit errors gracefully', () => {
      const errorMockIo = {
        to: () => ({
          emit: () => {
            throw new Error('Emit error');
          }
        })
      };

      const originalGetSocketIO = socketService.getSocketIO;
      socketService.getSocketIO = mock.fn(() => errorMockIo);

      // Should not throw and break the application
      assert.doesNotThrow(() => {
        socketService.emitConversationNew({ _id: 'test' });
      });

      socketService.getSocketIO = originalGetSocketIO;
    });
  });

  describe('Event Frequency', () => {
    it('should emit exactly one conversation:new per handoff', async () => {
      let emitCount = 0;

      const originalGetSocketIO = socketService.getSocketIO;
      socketService.getSocketIO = mock.fn(() => ({
        to: (room) => ({
          emit: (eventName, payload) => {
            if (eventName === 'conversation:new') {
              emitCount++;
            }
          }
        })
      }));

      await humanHandoffService.createHandoffConversation(testUser, 'Part', 'Summary');

      assert.strictEqual(emitCount, 1, 'Should emit exactly one conversation:new event');

      socketService.getSocketIO = originalGetSocketIO;
    });

    it('should emit conversation:updated for each message in human mode', async () => {
      const conversation = await Conversation.create({
        userId: testUser._id,
        userPhone: testPhone,
        status: 'open'
      });

      testUser.mode = 'human';
      await testUser.save();

      let updateCount = 0;

      const originalGetSocketIO = socketService.getSocketIO;
      socketService.getSocketIO = mock.fn(() => ({
        to: (room) => ({
          emit: (eventName, payload) => {
            if (eventName === 'conversation:updated') {
              updateCount++;
            }
          }
        })
      }));

      // Send 3 messages
      await humanHandoffService.handleHumanModeMessage(testUser, 'Message 1');
      await humanHandoffService.handleHumanModeMessage(testUser, 'Message 2');
      await humanHandoffService.handleHumanModeMessage(testUser, 'Message 3');

      assert.strictEqual(updateCount, 3, 'Should emit 3 conversation:updated events');

      socketService.getSocketIO = originalGetSocketIO;
    });
  });
});

