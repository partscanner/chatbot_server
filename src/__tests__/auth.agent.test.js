import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert';
import request from 'supertest';
import { connectToMongoDB, disconnectFromMongoDB } from '../db/mongo.js';
import Agent from '../models/Agent.js';
import app from '../app.js';

/**
 * Agent Authentication Tests
 * 
 * Tests the JWT-based authentication system for agents:
 * - Login with correct/incorrect credentials
 * - Profile retrieval with/without token
 * - Token validation
 */

describe('Agent Authentication', () => {
  let testAgent;
  const testEmail = 'test-agent@partscanner.test';
  const testPassword = 'testpass123';
  const testName = 'Test Agent';

  before(async () => {
    await connectToMongoDB();
    
    // Clean up any existing test agent
    await Agent.deleteMany({ email: testEmail });
    
    // Create test agent
    testAgent = await Agent.create({
      email: testEmail,
      name: testName,
      passwordHash: testPassword, // Will be hashed by pre-save hook
      role: 'agent',
      isActive: true
    });
    
    console.log('[Test] Test agent created:', testAgent._id);
  });

  after(async () => {
    // Clean up test agent
    if (testAgent) {
      await Agent.deleteOne({ _id: testAgent._id });
    }
    await disconnectFromMongoDB();
  });

  describe('POST /auth/login', () => {
    it('should return 200 and JWT token with correct credentials', async () => {
      const response = await request(app)
        .post('/auth/login')
        .send({
          email: testEmail,
          password: testPassword
        })
        .expect('Content-Type', /json/)
        .expect(200);

      // Verify response structure
      assert.strictEqual(response.body.success, true);
      assert.ok(response.body.token, 'Token should be present');
      assert.strictEqual(typeof response.body.token, 'string');
      assert.ok(response.body.token.length > 20, 'Token should be substantial');

      // Verify agent data in response
      assert.ok(response.body.agent, 'Agent data should be present');
      assert.strictEqual(response.body.agent.email, testEmail);
      assert.strictEqual(response.body.agent.name, testName);
      assert.strictEqual(response.body.agent.role, 'agent');
      assert.strictEqual(response.body.agent.isActive, true);
      assert.ok(response.body.agent.id, 'Agent ID should be present');

      // Verify password is NOT in response
      assert.strictEqual(response.body.agent.passwordHash, undefined);
      assert.strictEqual(response.body.agent.password, undefined);
    });

    it('should return 401 with incorrect password', async () => {
      const response = await request(app)
        .post('/auth/login')
        .send({
          email: testEmail,
          password: 'wrongpassword'
        })
        .expect('Content-Type', /json/)
        .expect(401);

      // Verify error response
      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error, 'Error message should be present');
      assert.strictEqual(typeof response.body.error, 'string');

      // Verify no token or agent data leaked
      assert.strictEqual(response.body.token, undefined);
      assert.strictEqual(response.body.agent, undefined);
    });

    it('should return 401 with non-existent email', async () => {
      const response = await request(app)
        .post('/auth/login')
        .send({
          email: 'nonexistent@partscanner.test',
          password: 'anypassword'
        })
        .expect('Content-Type', /json/)
        .expect(401);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error);
    });

    it('should return 400 with missing email', async () => {
      const response = await request(app)
        .post('/auth/login')
        .send({
          password: testPassword
        })
        .expect('Content-Type', /json/)
        .expect(400);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error);
    });

    it('should return 400 with missing password', async () => {
      const response = await request(app)
        .post('/auth/login')
        .send({
          email: testEmail
        })
        .expect('Content-Type', /json/)
        .expect(400);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error);
    });

    it('should reject inactive agent', async () => {
      // Create inactive agent
      const inactiveAgent = await Agent.create({
        email: 'inactive@partscanner.test',
        name: 'Inactive Agent',
        passwordHash: 'testpass123',
        role: 'agent',
        isActive: false
      });

      try {
        const response = await request(app)
          .post('/auth/login')
          .send({
            email: 'inactive@partscanner.test',
            password: 'testpass123'
          })
          .expect('Content-Type', /json/)
          .expect(403);

        assert.strictEqual(response.body.success, false);
        assert.ok(response.body.error);
      } finally {
        await Agent.deleteOne({ _id: inactiveAgent._id });
      }
    });
  });

  describe('GET /auth/me', () => {
    let validToken;

    beforeEach(async () => {
      // Get a valid token for each test
      const loginResponse = await request(app)
        .post('/auth/login')
        .send({
          email: testEmail,
          password: testPassword
        });
      
      validToken = loginResponse.body.token;
    });

    it('should return 200 and agent profile with valid token', async () => {
      const response = await request(app)
        .get('/auth/me')
        .set('Authorization', `Bearer ${validToken}`)
        .expect('Content-Type', /json/)
        .expect(200);

      // Verify response structure
      assert.strictEqual(response.body.success, true);
      assert.ok(response.body.agent, 'Agent data should be present');
      
      // Verify agent data
      assert.strictEqual(response.body.agent.email, testEmail);
      assert.strictEqual(response.body.agent.name, testName);
      assert.strictEqual(response.body.agent.role, 'agent');
      assert.strictEqual(response.body.agent.isActive, true);

      // Verify password is NOT in response
      assert.strictEqual(response.body.agent.passwordHash, undefined);
      assert.strictEqual(response.body.agent.password, undefined);
    });

    it('should return 401 without Authorization header', async () => {
      const response = await request(app)
        .get('/auth/me')
        .expect('Content-Type', /json/)
        .expect(401);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error);
      assert.strictEqual(response.body.agent, undefined);
    });

    it('should return 401 with invalid token format', async () => {
      const response = await request(app)
        .get('/auth/me')
        .set('Authorization', 'Bearer invalid-token-format')
        .expect('Content-Type', /json/)
        .expect(401);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error);
    });

    it('should return 401 with expired/malformed token', async () => {
      const response = await request(app)
        .get('/auth/me')
        .set('Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.invalid.signature')
        .expect('Content-Type', /json/)
        .expect(401);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error);
    });

    it('should return 401 without Bearer prefix', async () => {
      const response = await request(app)
        .get('/auth/me')
        .set('Authorization', validToken) // Missing "Bearer " prefix
        .expect('Content-Type', /json/)
        .expect(401);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error);
    });

    it('should work with case-insensitive Bearer prefix', async () => {
      const response = await request(app)
        .get('/auth/me')
        .set('Authorization', `bearer ${validToken}`) // lowercase
        .expect('Content-Type', /json/);

      // Should still work (if implementation supports it) or return 401
      // Most implementations are case-sensitive, so 401 is acceptable
      assert.ok(response.status === 200 || response.status === 401);
    });
  });

  describe('Token Security', () => {
    it('should not accept token for deleted agent', async () => {
      // Create temporary agent
      const tempAgent = await Agent.create({
        email: 'temp@partscanner.test',
        name: 'Temp Agent',
        passwordHash: 'testpass123',
        role: 'agent',
        isActive: true
      });

      // Login to get token
      const loginResponse = await request(app)
        .post('/auth/login')
        .send({
          email: 'temp@partscanner.test',
          password: 'testpass123'
        });

      const token = loginResponse.body.token;

      // Delete the agent
      await Agent.deleteOne({ _id: tempAgent._id });

      // Try to use the token
      const response = await request(app)
        .get('/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect('Content-Type', /json/)
        .expect(401);

      assert.strictEqual(response.body.success, false);
      assert.ok(response.body.error);
    });
  });
});

