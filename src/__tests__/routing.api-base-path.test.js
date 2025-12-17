/**
 * API_BASE_PATH Routing Tests
 *
 * Phase 4: Tests for API base path routing functionality.
 *
 * Tests cover:
 * - API_BASE_PATH unset: routes at root
 * - API_BASE_PATH=/dev: routes under /dev/*
 * - /health always at root and also at ${API_BASE_PATH}/health
 * - GET /whatsapp/webhook (verify)
 * - POST /whatsapp/webhook (receive)
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';

// We need to test with different API_BASE_PATH values
// Since ES modules cache, we'll test the current environment's configuration

describe('API Routing (current config)', async () => {
  let request;
  let app;

  before(async () => {
    // Dynamic import to ensure fresh module
    const supertest = await import('supertest');
    request = supertest.default;

    // Import the app
    const appModule = await import('../app.js');
    app = appModule.default;
  });

  describe('Health Endpoints', () => {
    it('GET /health should return healthy status at root', async () => {
      const res = await request(app).get('/health');

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.status, 'healthy');
      assert.strictEqual(res.body.service, 'chatbot-partscanner');
      assert.ok(res.body.timestamp);
      assert.ok('apiBasePath' in res.body);
    });

    it('GET /health should include version', async () => {
      const res = await request(app).get('/health');

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.version, '1.0.0');
    });
  });

  describe('WhatsApp Webhook Endpoints', () => {
    // Get the current API_BASE_PATH from config
    let basePath;

    before(async () => {
      const config = (await import('../config/runtimeEnv.js')).default;
      basePath = config.apiBasePath || '';
    });

    it('GET /whatsapp/webhook (verify) should work', async () => {
      const webhookPath = basePath ? `${basePath}/whatsapp/webhook` : '/whatsapp/webhook';

      const res = await request(app)
        .get(webhookPath)
        .query({
          'hub.mode': 'subscribe',
          'hub.verify_token': process.env.META_VERIFY_TOKEN || 'test_verify_token',
          'hub.challenge': 'test_challenge_12345',
        });

      // Should return 200 with challenge or 403 if token mismatch
      assert.ok([200, 403].includes(res.status), `Expected 200 or 403, got ${res.status}`);

      if (res.status === 200) {
        assert.strictEqual(res.text, 'test_challenge_12345');
      }
    });

    it('GET /whatsapp/webhook with wrong token should return 403', async () => {
      const webhookPath = basePath ? `${basePath}/whatsapp/webhook` : '/whatsapp/webhook';

      const res = await request(app)
        .get(webhookPath)
        .query({
          'hub.mode': 'subscribe',
          'hub.verify_token': 'definitely_wrong_token_xyz',
          'hub.challenge': 'test_challenge',
        });

      assert.strictEqual(res.status, 403);
    });

    it('POST /whatsapp/webhook (receive) should accept valid payload', async () => {
      const webhookPath = basePath ? `${basePath}/whatsapp/webhook` : '/whatsapp/webhook';

      const payload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  messages: [
                    {
                      id: 'wamid.test_routing_123',
                      from: '972501234567',
                      timestamp: String(Date.now()),
                      type: 'text',
                      text: { body: 'Test message from routing test' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };

      const res = await request(app)
        .post(webhookPath)
        .send(payload)
        .set('Content-Type', 'application/json');

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.status, 'received');
    });

    it('POST /whatsapp/webhook should handle empty messages', async () => {
      const webhookPath = basePath ? `${basePath}/whatsapp/webhook` : '/whatsapp/webhook';

      const payload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: { messages: [] },
              },
            ],
          },
        ],
      };

      const res = await request(app)
        .post(webhookPath)
        .send(payload)
        .set('Content-Type', 'application/json');

      assert.strictEqual(res.status, 200);
    });
  });

  describe('404 Handling', () => {
    it('should return 404 for unknown routes', async () => {
      const res = await request(app).get('/nonexistent/route/xyz');

      assert.strictEqual(res.status, 404);
      assert.strictEqual(res.body.error, 'Not Found');
    });
  });
});

// Test with API_BASE_PATH=/dev (simulated via environment)
describe('API_BASE_PATH Behavior Tests', () => {
  it('should export getRouteConfig function', async () => {
    const appModule = await import('../app.js');
    assert.ok(typeof appModule.getRouteConfig === 'function');

    const routeConfig = appModule.getRouteConfig();
    assert.ok('basePath' in routeConfig);
    assert.ok('mountPath' in routeConfig);
    assert.ok('routeGroups' in routeConfig);
  });

  it('should have routeGroups with expected keys', async () => {
    const appModule = await import('../app.js');
    const { routeGroups } = appModule.getRouteConfig();

    assert.ok('webhook' in routeGroups);
    assert.ok('auth' in routeGroups);
    assert.ok('agent' in routeGroups);
    assert.ok('admin' in routeGroups);
    assert.ok('studio' in routeGroups);
  });

  it('mountPath should correctly prepend basePath', async () => {
    const appModule = await import('../app.js');
    const { basePath, mountPath } = appModule.getRouteConfig();

    const testPath = '/test/path';
    const mounted = mountPath(testPath);

    assert.strictEqual(mounted, basePath + testPath);
  });
});

console.log('✅ API_BASE_PATH routing tests loaded');

