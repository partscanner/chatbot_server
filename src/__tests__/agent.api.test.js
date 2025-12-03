import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert';
import request from 'supertest';
import { connectToMongoDB, disconnectFromMongoDB } from '../db/mongo.js';
import Agent from '../models/Agent.js';
import User from '../models/User.js';
import Conversation from '../models/Conversation.js';
import ConversationMessage from '../models/ConversationMessage.js';
import app from '../app.js';

/**
 * Agent API Tests
 * 
 * Tests the agent-facing REST API endpoints:
 * - GET /agent/conversations - List conversations
 * - GET /agent/conversations/:id - Get conversation details
 * - GET /agent/conversations/:id/messages - Get messages
 * - POST /agent/conversations/:id/reply - Send reply (mocked WhatsApp)
 * - PATCH /agent/conversations/:id/close - Close conversation
 */

describe('Agent API', () => {
  let testAgent;
  let authToken;
  const testEmail = 'agent-api-test@partscanner.test';
  const testPassword = 'testpass123';
  
  const testPhone1 = '972557700860';
  const testPhone2 = '972557700861';
  let testUser1, testUser2;
  let testConvo1, testConvo2;

  before(async () => {
    await connectToMongoDB();

    // Create test agent
    await Agent.deleteMany({ email: testEmail });
    testAgent = await Agent.create({
      email: testEmail,
      name: 'API Test Agent',
      passwordHash: testPassword,
      role: 'agent',
      isActive: true
    });

    // Login to get token
    const loginResponse = await request(app)
      .post('/auth/login')
      .send({ email: testEmail, password: testPassword });
    
    authToken = loginResponse.body.token;

    console.log('[Test] Agent API test agent created and authenticated');
  });

  after(async () => {
    // Clean up
    await Agent.deleteOne({ _id: testAgent._id });
    await User.deleteMany({ phone: { $in: [testPhone1, testPhone2] } });
    await Conversation.deleteMany({ userPhone: { $in: [testPhone1, testPhone2] } });
    await ConversationMessage.deleteMany({});
    await disconnectFromMongoDB();
  });

  beforeEach(async () => {
    // Clean up and create fresh test data
    await User.deleteMany({ phone: { $in: [testPhone1, testPhone2] } });
    await Conversation.deleteMany({ userPhone: { $in: [testPhone1, testPhone2] } });
    await ConversationMessage.deleteMany({});

    // Create test users
    testUser1 = await User.create({
      phone: testPhone1,
      language: 'he',
      mode: 'human',
      state: 'awaiting_part_for_new_car',
      lastPlate: '12345678',
      lastVehicle: { make: 'Toyota', model: 'Corolla', year: '2020' }
    });

    testUser2 = await User.create({
      phone: testPhone2,
      language: 'he',
      mode: 'human',
      state: 'idle',
      lastPlate: '87654321'
    });

    // Create test conversations
    testConvo1 = await Conversation.create({
      userId: testUser1._id,
      userPhone: testPhone1,
      status: 'open',
      plate: '12345678',
      vehicle: { make: 'Toyota', model: 'Corolla', year: '2020' },
      partDescription: 'Front bumper',
      unreadCount: 2,
      lastMessageAt: new Date(),
      lastMessagePreview: 'I need a front bumper'
    });

    testConvo2 = await Conversation.create({
      userId: testUser2._id,
      userPhone: testPhone2,
      status: 'open',
      plate: '87654321',
      unreadCount: 1,
      lastMessageAt: new Date(Date.now() - 1000 * 60), // 1 minute ago
      lastMessagePreview: 'Looking for parts'
    });

    // Create some messages for testConvo1
    await ConversationMessage.create({
      conversationId: testConvo1._id,
      direction: 'inbound',
      text: 'I need a front bumper',
      userId: testUser1._id
    });

    await ConversationMessage.create({
      conversationId: testConvo1._id,
      direction: 'inbound',
      text: 'For my 2020 Toyota Corolla',
      userId: testUser1._id
    });
  });

  describe('GET /agent/conversations', () => {
    it('should require authentication', async () => {
      const response = await request(app)
        .get('/agent/conversations')
        .expect('Content-Type', /json/)
        .expect(401);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error);
    });

    it('should list open conversations', async () => {
      const response = await request(app)
        .get('/agent/conversations')
        .set('Authorization', `Bearer ${authToken}`)
        .expect('Content-Type', /json/)
        .expect(200);

      assert.strictEqual(response.body.success, true);
      assert.ok(Array.isArray(response.body.items));
      assert.strictEqual(response.body.items.length, 2);
      
      // Should be sorted by lastMessageAt descending
      const firstConvo = response.body.items[0];
      const secondConvo = response.body.items[1];
      assert.ok(
        new Date(firstConvo.lastMessageAt) >= new Date(secondConvo.lastMessageAt),
        'Should be sorted by lastMessageAt desc'
      );

      // Verify structure
      assert.strictEqual(firstConvo.status, 'open');
      assert.ok(firstConvo.userPhone);
      assert.ok(firstConvo.lastMessagePreview);
    });

    it('should filter by status', async () => {
      // Close one conversation
      testConvo2.status = 'closed';
      await testConvo2.save();

      const response = await request(app)
        .get('/agent/conversations?status=open')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.items.length, 1);
      assert.strictEqual(response.body.items[0].status, 'open');
    });

    it('should support pagination', async () => {
      const response = await request(app)
        .get('/agent/conversations?page=1&pageSize=1')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.items.length, 1);
      assert.strictEqual(response.body.page, 1);
      assert.strictEqual(response.body.pageSize, 1);
      assert.strictEqual(response.body.total, 2);
    });

    it('should return 400 for invalid status', async () => {
      const response = await request(app)
        .get('/agent/conversations?status=invalid')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(400);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error);
    });
  });

  describe('GET /agent/conversations/:id', () => {
    it('should require authentication', async () => {
      await request(app)
        .get(`/agent/conversations/${testConvo1._id}`)
        .expect(401);
    });

    it('should return conversation details', async () => {
      const response = await request(app)
        .get(`/agent/conversations/${testConvo1._id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.success, true);
      assert.ok(response.body.conversation);
      
      const convo = response.body.conversation;
      assert.strictEqual(convo._id.toString(), testConvo1._id.toString());
      assert.strictEqual(convo.userPhone, testPhone1);
      assert.strictEqual(convo.status, 'open');
      assert.strictEqual(convo.plate, '12345678');
      assert.ok(convo.vehicle);
      assert.strictEqual(convo.vehicle.make, 'Toyota');
    });

    it('should return 404 for non-existent conversation', async () => {
      const fakeId = '507f1f77bcf86cd799439011';
      const response = await request(app)
        .get(`/agent/conversations/${fakeId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error);
    });
  });

  describe('GET /agent/conversations/:id/messages', () => {
    it('should require authentication', async () => {
      await request(app)
        .get(`/agent/conversations/${testConvo1._id}/messages`)
        .expect(401);
    });

    it('should return messages for conversation', async () => {
      const response = await request(app)
        .get(`/agent/conversations/${testConvo1._id}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.success, true);
      assert.ok(Array.isArray(response.body.messages));
      assert.strictEqual(response.body.messages.length, 2);
      
      // Should be ordered ascending by createdAt
      const firstMsg = response.body.messages[0];
      const secondMsg = response.body.messages[1];
      assert.ok(
        new Date(firstMsg.createdAt) <= new Date(secondMsg.createdAt),
        'Should be ordered by createdAt asc'
      );

      // Verify structure
      assert.strictEqual(firstMsg.direction, 'inbound');
      assert.strictEqual(firstMsg.text, 'I need a front bumper');
    });

    it('should support limit parameter', async () => {
      const response = await request(app)
        .get(`/agent/conversations/${testConvo1._id}/messages?limit=1`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.messages.length, 1);
    });

    it('should return 404 for non-existent conversation', async () => {
      const fakeId = '507f1f77bcf86cd799439011';
      await request(app)
        .get(`/agent/conversations/${fakeId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);
    });
  });

  describe('POST /agent/conversations/:id/reply', () => {
    it('should require authentication', async () => {
      await request(app)
        .post(`/agent/conversations/${testConvo1._id}/reply`)
        .send({ text: 'Test reply' })
        .expect(401);
    });

    it('should create outbound message', async () => {
      const replyText = 'We have several options for front bumpers';

      const response = await request(app)
        .post(`/agent/conversations/${testConvo1._id}/reply`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ text: replyText })
        .expect(200);

      assert.strictEqual(response.body.success, true);
      assert.ok(response.body.message);
      
      const message = response.body.message;
      assert.strictEqual(message.direction, 'outbound');
      assert.strictEqual(message.text, replyText);
      assert.ok(message.agentId);

      // Verify message in database
      const dbMessage = await ConversationMessage.findById(message._id);
      assert.ok(dbMessage);
      assert.strictEqual(dbMessage.direction, 'outbound');
      assert.strictEqual(dbMessage.agentId.toString(), testAgent._id.toString());
    });

    it('should update conversation lastMessageAt and preview', async () => {
      const replyText = 'Test reply for preview';
      const originalLastMessageAt = testConvo1.lastMessageAt;

      // Wait a bit to ensure time difference
      await new Promise(resolve => setTimeout(resolve, 10));

      await request(app)
        .post(`/agent/conversations/${testConvo1._id}/reply`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ text: replyText })
        .expect(200);

      const updatedConvo = await Conversation.findById(testConvo1._id);
      assert.ok(updatedConvo.lastMessageAt > originalLastMessageAt);
      assert.ok(updatedConvo.lastMessagePreview.includes(replyText));
    });

    it('should return 400 with empty text', async () => {
      const response = await request(app)
        .post(`/agent/conversations/${testConvo1._id}/reply`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ text: '' })
        .expect(400);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error);
    });

    it('should return 400 with missing text', async () => {
      await request(app)
        .post(`/agent/conversations/${testConvo1._id}/reply`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(400);
    });

    it('should return 404 for non-existent conversation', async () => {
      const fakeId = '507f1f77bcf86cd799439011';
      await request(app)
        .post(`/agent/conversations/${fakeId}/reply`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ text: 'Test' })
        .expect(404);
    });

    it('should return 400 for closed conversation', async () => {
      testConvo1.status = 'closed';
      await testConvo1.save();

      const response = await request(app)
        .post(`/agent/conversations/${testConvo1._id}/reply`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ text: 'Test reply' })
        .expect(400);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error);
    });
  });

  describe('PATCH /agent/conversations/:id/close', () => {
    it('should require authentication', async () => {
      await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/close`)
        .expect(401);
    });

    it('should close conversation and return user to bot mode', async () => {
      const response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/close`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.success, true);
      assert.ok(response.body.conversation);
      
      const conversation = response.body.conversation;
      assert.strictEqual(conversation.status, 'closed');
      assert.strictEqual(conversation.unreadCount, 0);

      // Verify in database
      const dbConvo = await Conversation.findById(testConvo1._id);
      assert.strictEqual(dbConvo.status, 'closed');
      assert.strictEqual(dbConvo.unreadCount, 0);

      // Verify user mode changed
      const user = await User.findById(testUser1._id);
      assert.strictEqual(user.mode, 'bot');
      assert.strictEqual(user.state, 'idle');
    });

    it('should return 404 for non-existent conversation', async () => {
      const fakeId = '507f1f77bcf86cd799439011';
      await request(app)
        .patch(`/agent/conversations/${fakeId}/close`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);
    });

    it('should return 400 for already closed conversation', async () => {
      // Close it first
      await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/close`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      // Try to close again
      const response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/close`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(400);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error);
    });

    it('should reset user state to idle', async () => {
      // Ensure user has specific state
      testUser1.state = 'awaiting_part_for_saved_car';
      await testUser1.save();

      await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/close`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      const user = await User.findById(testUser1._id);
      assert.strictEqual(user.state, 'idle');
      assert.strictEqual(user.mode, 'bot');
    });
  });

  describe('Authorization', () => {
    it('should reject requests without Bearer prefix', async () => {
      await request(app)
        .get('/agent/conversations')
        .set('Authorization', authToken) // Missing "Bearer "
        .expect(401);
    });

    it('should reject requests with invalid token', async () => {
      await request(app)
        .get('/agent/conversations')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);
    });
  });

  describe('Multiple Conversations', () => {
    it('should handle multiple open conversations correctly', async () => {
      // Create more conversations
      const user3 = await User.create({ phone: '972557700862', mode: 'human' });
      const user4 = await User.create({ phone: '972557700863', mode: 'human' });

      await Conversation.create({
        userId: user3._id,
        userPhone: '972557700862',
        status: 'open',
        lastMessageAt: new Date(Date.now() - 2000)
      });

      await Conversation.create({
        userId: user4._id,
        userPhone: '972557700863',
        status: 'open',
        lastMessageAt: new Date(Date.now() - 3000)
      });

      const response = await request(app)
        .get('/agent/conversations?status=open')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.ok(response.body.items.length >= 4);
      assert.strictEqual(response.body.success, true);

      // Clean up
      await User.deleteMany({ phone: { $in: ['972557700862', '972557700863'] } });
      await Conversation.deleteMany({ userPhone: { $in: ['972557700862', '972557700863'] } });
    });
  });

  describe('GET /agent/agents', () => {
    it('should require authentication', async () => {
      await request(app)
        .get('/agent/agents')
        .expect(401);
    });

    it('should list active agents', async () => {
      const response = await request(app)
        .get('/agent/agents')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.success, true);
      assert.ok(Array.isArray(response.body.items));
      assert.ok(response.body.items.length >= 1);

      // Verify structure
      const agent = response.body.items.find(a => a.email === testEmail);
      assert.ok(agent);
      assert.ok(agent.id);
      assert.ok(agent.name);
      assert.ok(agent.email);
      assert.strictEqual(agent.isActive, true);
    });

    it('should not include inactive agents', async () => {
      // Create an inactive agent
      const inactiveAgent = await Agent.create({
        email: 'inactive-test@partscanner.test',
        name: 'Inactive Agent',
        passwordHash: 'test123',
        role: 'agent',
        isActive: false
      });

      try {
        const response = await request(app)
          .get('/agent/agents')
          .set('Authorization', `Bearer ${authToken}`)
          .expect(200);

        const inactiveInList = response.body.items.find(
          a => a.email === 'inactive-test@partscanner.test'
        );
        assert.strictEqual(inactiveInList, undefined);
      } finally {
        await Agent.deleteOne({ _id: inactiveAgent._id });
      }
    });
  });

  describe('PATCH /agent/conversations/:id/assign', () => {
    let secondAgent;

    before(async () => {
      // Create a second agent for assignment tests
      secondAgent = await Agent.create({
        email: 'second-agent@partscanner.test',
        name: 'Second Agent',
        passwordHash: 'test123',
        role: 'agent',
        isActive: true
      });
    });

    after(async () => {
      await Agent.deleteOne({ _id: secondAgent._id });
    });

    it('should require authentication', async () => {
      await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/assign`)
        .send({ assignedAgentId: testAgent._id })
        .expect(401);
    });

    it('should assign conversation to agent using assignedAgentId', async () => {
      const response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/assign`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ assignedAgentId: secondAgent._id.toString() })
        .expect(200);

      assert.strictEqual(response.body.success, true);
      assert.ok(response.body.conversation);
      assert.ok(response.body.conversation.assignedAgent);
      assert.strictEqual(
        response.body.conversation.assignedAgent._id.toString(),
        secondAgent._id.toString()
      );
      assert.strictEqual(response.body.conversation.assignedAgent.name, 'Second Agent');
    });

    it('should also accept agentId for backward compatibility', async () => {
      // First clear any existing assignment
      await Conversation.findByIdAndUpdate(testConvo1._id, { assignedAgent: null });

      const response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/assign`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ agentId: secondAgent._id.toString() })
        .expect(200);

      assert.strictEqual(response.body.success, true);
      assert.ok(response.body.conversation.assignedAgent);
      assert.strictEqual(
        response.body.conversation.assignedAgent._id.toString(),
        secondAgent._id.toString()
      );
    });

    it('should unassign conversation when assignedAgentId is null', async () => {
      // First assign
      await Conversation.findByIdAndUpdate(testConvo1._id, {
        assignedAgent: secondAgent._id
      });

      // Then unassign
      const response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/assign`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ assignedAgentId: null })
        .expect(200);

      assert.strictEqual(response.body.success, true);
      assert.strictEqual(response.body.conversation.assignedAgent, null);
    });

    it('should allow repeated assign/unassign cycles', async () => {
      // Clear any initial assignment
      await Conversation.findByIdAndUpdate(testConvo1._id, { assignedAgent: null });

      // Cycle 1: Assign
      let response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/assign`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ assignedAgentId: secondAgent._id.toString() })
        .expect(200);
      assert.ok(response.body.conversation.assignedAgent);
      assert.strictEqual(response.body.conversation.assignedAgent._id.toString(), secondAgent._id.toString());

      // Cycle 1: Clear
      response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/assign`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ assignedAgentId: null })
        .expect(200);
      assert.strictEqual(response.body.conversation.assignedAgent, null);

      // Cycle 2: Assign again
      response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/assign`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ assignedAgentId: secondAgent._id.toString() })
        .expect(200);
      assert.ok(response.body.conversation.assignedAgent);
      assert.strictEqual(response.body.conversation.assignedAgent._id.toString(), secondAgent._id.toString());

      // Cycle 2: Clear again
      response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/assign`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ assignedAgentId: null })
        .expect(200);
      assert.strictEqual(response.body.conversation.assignedAgent, null);

      // Cycle 3: Assign one more time
      response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/assign`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ assignedAgentId: secondAgent._id.toString() })
        .expect(200);
      assert.ok(response.body.conversation.assignedAgent);
      assert.strictEqual(response.body.conversation.assignedAgent._id.toString(), secondAgent._id.toString());

      // Verify in database
      const dbConvo = await Conversation.findById(testConvo1._id);
      assert.strictEqual(dbConvo.assignedAgent.toString(), secondAgent._id.toString());
    });

    it('should return 400 for invalid assignedAgentId', async () => {
      const response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/assign`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ assignedAgentId: 'invalid-id' })
        .expect(400);

      assert.strictEqual(response.body.success, false);
    });

    it('should return 404 for non-existent agent', async () => {
      const fakeAgentId = '507f1f77bcf86cd799439011';
      const response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/assign`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ assignedAgentId: fakeAgentId })
        .expect(404);

      assert.strictEqual(response.body.success, false);
    });

    it('should return 400 for inactive agent', async () => {
      // Create inactive agent
      const inactiveAgent = await Agent.create({
        email: 'inactive-assign@partscanner.test',
        name: 'Inactive',
        passwordHash: 'test123',
        role: 'agent',
        isActive: false
      });

      try {
        const response = await request(app)
          .patch(`/agent/conversations/${testConvo1._id}/assign`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({ assignedAgentId: inactiveAgent._id.toString() })
          .expect(400);

        assert.strictEqual(response.body.success, false);
        assert.ok(response.body.error.includes('inactive'));
      } finally {
        await Agent.deleteOne({ _id: inactiveAgent._id });
      }
    });

    it('should return 404 for non-existent conversation', async () => {
      const fakeConvoId = '507f1f77bcf86cd799439011';
      await request(app)
        .patch(`/agent/conversations/${fakeConvoId}/assign`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ assignedAgentId: testAgent._id.toString() })
        .expect(404);
    });
  });

  describe('Filtering by agent', () => {
    let assignedAgent;

    before(async () => {
      assignedAgent = await Agent.create({
        email: 'filter-test@partscanner.test',
        name: 'Filter Test Agent',
        passwordHash: 'test123',
        role: 'agent',
        isActive: true
      });
    });

    after(async () => {
      await Agent.deleteOne({ _id: assignedAgent._id });
    });

    it('should filter conversations by agentId', async () => {
      // Assign testConvo1 to assignedAgent
      await Conversation.findByIdAndUpdate(testConvo1._id, {
        assignedAgent: assignedAgent._id
      });

      const response = await request(app)
        .get(`/agent/conversations?agentId=${assignedAgent._id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.success, true);
      assert.strictEqual(response.body.items.length, 1);
      assert.strictEqual(
        response.body.items[0]._id.toString(),
        testConvo1._id.toString()
      );
    });

    it('should filter by mine=true using authenticated agent', async () => {
      // Assign testConvo2 to testAgent (the authenticated agent)
      await Conversation.findByIdAndUpdate(testConvo2._id, {
        assignedAgent: testAgent._id
      });

      const response = await request(app)
        .get('/agent/conversations?mine=true')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.success, true);
      
      // All returned conversations should be assigned to testAgent
      for (const convo of response.body.items) {
        if (convo.assignedAgent) {
          assert.strictEqual(
            convo.assignedAgent._id.toString(),
            testAgent._id.toString()
          );
        }
      }
    });

    it('should return 400 for invalid agentId format', async () => {
      const response = await request(app)
        .get('/agent/conversations?agentId=invalid-format')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(400);

      assert.strictEqual(response.body.success, false);
    });

    it('should populate assignedAgent in conversation list', async () => {
      // Assign agent
      await Conversation.findByIdAndUpdate(testConvo1._id, {
        assignedAgent: assignedAgent._id
      });

      const response = await request(app)
        .get('/agent/conversations')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      const convo = response.body.items.find(
        c => c._id.toString() === testConvo1._id.toString()
      );
      
      assert.ok(convo);
      assert.ok(convo.assignedAgent);
      assert.strictEqual(convo.assignedAgent.name, 'Filter Test Agent');
      assert.strictEqual(convo.assignedAgent.email, 'filter-test@partscanner.test');
    });
  });

  describe('PATCH /agent/conversations/:id/workflow-status', () => {
    beforeEach(async () => {
      // Reset conversation to default state
      await Conversation.findByIdAndUpdate(testConvo1._id, {
        status: 'open',
        workflowStatus: 'new'
      });
    });

    it('should require authentication', async () => {
      await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/workflow-status`)
        .send({ workflowStatus: 'in_progress' })
        .expect(401);
    });

    it('should accept in_progress as valid workflowStatus', async () => {
      const response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/workflow-status`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ workflowStatus: 'in_progress' })
        .expect(200);

      assert.strictEqual(response.body.success, true);
      assert.strictEqual(response.body.conversation.workflowStatus, 'in_progress');
      // Should remain open
      assert.strictEqual(response.body.conversation.status, 'open');
    });

    it('should mark as won and close conversation', async () => {
      const response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/workflow-status`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ workflowStatus: 'won' })
        .expect(200);

      assert.strictEqual(response.body.success, true);
      assert.strictEqual(response.body.conversation.workflowStatus, 'won');
      assert.strictEqual(response.body.conversation.status, 'closed');

      // Verify user is reset to bot mode
      const user = await User.findById(testUser._id);
      assert.strictEqual(user.mode, 'bot');
      assert.strictEqual(user.state, 'idle');
    });

    it('should mark as lost and close conversation', async () => {
      // Reset user to human mode first
      await User.findByIdAndUpdate(testUser._id, { mode: 'human', state: 'idle' });

      const response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/workflow-status`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ workflowStatus: 'lost' })
        .expect(200);

      assert.strictEqual(response.body.success, true);
      assert.strictEqual(response.body.conversation.workflowStatus, 'lost');
      assert.strictEqual(response.body.conversation.status, 'closed');

      // Verify user is reset to bot mode
      const user = await User.findById(testUser._id);
      assert.strictEqual(user.mode, 'bot');
    });

    it('should reject invalid workflowStatus values', async () => {
      const response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/workflow-status`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ workflowStatus: 'invalid_status' })
        .expect(400);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error.includes('Invalid workflowStatus'));
    });

    it('should reject new as manually settable status', async () => {
      const response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/workflow-status`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ workflowStatus: 'new' })
        .expect(400);

      assert.strictEqual(response.body.success, false);
    });

    it('should reject no_answer as manually settable status', async () => {
      const response = await request(app)
        .patch(`/agent/conversations/${testConvo1._id}/workflow-status`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ workflowStatus: 'no_answer' })
        .expect(400);

      assert.strictEqual(response.body.success, false);
    });

    it('should return 404 for non-existent conversation', async () => {
      const fakeConvoId = '507f1f77bcf86cd799439011';
      await request(app)
        .patch(`/agent/conversations/${fakeConvoId}/workflow-status`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ workflowStatus: 'won' })
        .expect(404);
    });
  });

  describe('GET /agent/conversations - workflowStatus filtering', () => {
    beforeEach(async () => {
      // Set up conversations with different workflow statuses
      await Conversation.findByIdAndUpdate(testConvo1._id, {
        status: 'open',
        workflowStatus: 'new'
      });
      await Conversation.findByIdAndUpdate(testConvo2._id, {
        status: 'open',
        workflowStatus: 'in_progress'
      });
    });

    it('should filter by workflowStatus=new', async () => {
      const response = await request(app)
        .get('/agent/conversations?workflowStatus=new')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.success, true);
      // All returned conversations should have workflowStatus=new
      for (const convo of response.body.items) {
        assert.strictEqual(convo.workflowStatus, 'new');
      }
    });

    it('should filter by workflowStatus=in_progress', async () => {
      const response = await request(app)
        .get('/agent/conversations?workflowStatus=in_progress')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.success, true);
      for (const convo of response.body.items) {
        assert.strictEqual(convo.workflowStatus, 'in_progress');
      }
    });

    it('should force status=open for workflowStatus=new', async () => {
      // Even if status=closed is passed, workflowStatus=new should force open
      const response = await request(app)
        .get('/agent/conversations?status=closed&workflowStatus=new')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.success, true);
      for (const convo of response.body.items) {
        assert.strictEqual(convo.status, 'open');
        assert.strictEqual(convo.workflowStatus, 'new');
      }
    });

    it('should filter by workflowStatus=won regardless of status', async () => {
      // Create a won conversation
      await Conversation.findByIdAndUpdate(testConvo1._id, {
        status: 'closed',
        workflowStatus: 'won'
      });

      const response = await request(app)
        .get('/agent/conversations?workflowStatus=won')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.success, true);
      for (const convo of response.body.items) {
        assert.strictEqual(convo.workflowStatus, 'won');
      }
    });

    it('should reject invalid workflowStatus query param', async () => {
      const response = await request(app)
        .get('/agent/conversations?workflowStatus=invalid')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(400);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error.includes('Invalid workflowStatus'));
    });

    it('should return conversations with workflowStatus field populated', async () => {
      const response = await request(app)
        .get('/agent/conversations')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.success, true);
      // All conversations should have workflowStatus defined
      for (const convo of response.body.items) {
        assert.ok(convo.workflowStatus !== undefined, 'workflowStatus should be defined');
        assert.ok(['new', 'in_progress', 'no_answer', 'won', 'lost'].includes(convo.workflowStatus));
      }
    });

    it('should default workflowStatus to "new" for conversations created without it', async () => {
      // Create a conversation without explicitly setting workflowStatus
      const newConvo = await Conversation.create({
        userId: testUser1._id,
        userPhone: testPhone1,
        status: 'open',
        plate: '99999999'
      });

      // Verify the saved document has workflowStatus = 'new' from Mongoose default
      const savedConvo = await Conversation.findById(newConvo._id);
      assert.strictEqual(savedConvo.workflowStatus, 'new', 'Mongoose default should set workflowStatus to "new"');

      // Clean up
      await Conversation.deleteOne({ _id: newConvo._id });
    });

    it('should normalize legacy conversations with null workflowStatus in API response', async () => {
      // Simulate a legacy conversation by directly setting workflowStatus to null in MongoDB
      const legacyConvo = await Conversation.create({
        userId: testUser1._id,
        userPhone: testPhone1,
        status: 'open',
        plate: '88888888'
      });
      
      // Manually set workflowStatus to null (simulating legacy data)
      await Conversation.updateOne(
        { _id: legacyConvo._id },
        { $set: { workflowStatus: null } }
      );

      // Verify it's actually null in DB
      const rawDoc = await Conversation.findById(legacyConvo._id).lean();
      assert.strictEqual(rawDoc.workflowStatus, null, 'workflowStatus should be null in DB');

      // Now fetch via API - should normalize to 'new'
      const response = await request(app)
        .get(`/agent/conversations/${legacyConvo._id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.success, true);
      assert.strictEqual(
        response.body.conversation.workflowStatus, 
        'new', 
        'API should normalize null workflowStatus to "new"'
      );

      // Clean up
      await Conversation.deleteOne({ _id: legacyConvo._id });
    });

    it('should normalize legacy conversations with undefined workflowStatus in list API', async () => {
      // Create a conversation and then unset workflowStatus (simulating legacy)
      const legacyConvo = await Conversation.create({
        userId: testUser1._id,
        userPhone: testPhone1,
        status: 'open',
        plate: '77777777'
      });

      // Unset workflowStatus to simulate legacy data created before field existed
      await Conversation.updateOne(
        { _id: legacyConvo._id },
        { $unset: { workflowStatus: '' } }
      );

      // Fetch list via API - should include normalized workflowStatus
      const response = await request(app)
        .get('/agent/conversations?status=open')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      assert.strictEqual(response.body.success, true);
      
      // Find our legacy conversation in the list
      const found = response.body.items.find(c => c._id === legacyConvo._id.toString());
      assert.ok(found, 'Legacy conversation should be in list');
      assert.strictEqual(
        found.workflowStatus, 
        'new', 
        'API should normalize undefined workflowStatus to "new"'
      );

      // Clean up
      await Conversation.deleteOne({ _id: legacyConvo._id });
    });
  });
});

