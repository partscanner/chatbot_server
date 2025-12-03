/**
 * Studio Webhook Safe Parsing Tests
 * 
 * Tests for the safe JSON parsing feature that handles Twilio Studio's
 * malformed JSON payloads (with raw newlines in string fields).
 * 
 * Background: Twilio Studio sometimes sends JSON where the "body" field
 * contains actual newline characters instead of escaped \n, which is
 * invalid JSON and causes express.json() to throw SyntaxError.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import request from 'supertest';
import app from '../app.js';
import { connectToMongoDB, disconnectFromMongoDB } from '../db/mongo.js';
import User from '../models/User.js';

// Test phone number (unique per test file)
const testPhone = '972999999999';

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

describe('Studio Webhook Safe Parsing', () => {
  before(async () => {
    await connectToMongoDB();
    // Clean up any existing test user
    await User.deleteMany({ phone: testPhone });
  });

  after(async () => {
    await User.deleteMany({ phone: testPhone });
    await disconnectFromMongoDB();
  });

  describe('POST /studio/bot-webhook - Valid JSON payloads', () => {
    it('should handle simple text message (no newline)', async () => {
      const payload = {
        from: `whatsapp:+${testPhone}`,
        body: '1234567 בקשה לטסט'
      };

      const response = await studioWebhookRequest()
        .set('Content-Type', 'text/plain')
        .send(JSON.stringify(payload))
        .expect(200);

      assert.strictEqual(response.body.handoff, false);
      assert.ok(typeof response.body.reply === 'string', 'reply should be a string');
    });

    it('should handle PascalCase Twilio fields (From, Body)', async () => {
      const payload = {
        From: `whatsapp:+${testPhone}`,
        Body: 'שלום זה הודעה בעברית',
        WaId: testPhone
      };

      const response = await studioWebhookRequest()
        .set('Content-Type', 'text/plain')
        .send(JSON.stringify(payload))
        .expect(200);

      assert.strictEqual(response.body.handoff, false);
      assert.ok(typeof response.body.reply === 'string');
    });
  });

  describe('POST /studio/bot-webhook - Malformed JSON with raw newlines', () => {
    it('should handle JSON with raw newline in body field (THE BUG CASE)', async () => {
      // This simulates the exact production error:
      // {"from": "whatsapp:+972545908505",
      //  "body": "9693967\nמכסה (פקק) למיכל דלק"}
      // Where \n is an ACTUAL newline character, not the escaped string \\n
      
      const rawPayload = '{\n' +
        `"from": "whatsapp:+${testPhone}",\n` +
        '"body": "9693967\n' +
        'מכסה (פקק) למיכל דלק"\n' +
        '}';

      const response = await studioWebhookRequest()
        .set('Content-Type', 'text/plain')
        .send(rawPayload)
        .expect(200);

      // Should NOT crash with SyntaxError
      assert.strictEqual(typeof response.body.handoff, 'boolean');
      assert.ok(typeof response.body.reply === 'string');
      // The message should be processed, not return an error message
      // (though it might return an error reply if validation fails)
    });

    it('should handle JSON with multiple newlines in body', async () => {
      const rawPayload = '{\n' +
        `"from": "whatsapp:+${testPhone}",\n` +
        '"body": "line1\n' +
        'line2\n' +
        'line3"\n' +
        '}';

      const response = await studioWebhookRequest()
        .set('Content-Type', 'text/plain')
        .send(rawPayload)
        .expect(200);

      assert.strictEqual(typeof response.body.handoff, 'boolean');
      assert.ok(typeof response.body.reply === 'string');
    });

    it('should handle JSON with carriage return + newline (Windows)', async () => {
      const rawPayload = '{\r\n' +
        `"from": "whatsapp:+${testPhone}",\r\n` +
        '"body": "test\r\n' +
        'message"\r\n' +
        '}';

      const response = await studioWebhookRequest()
        .set('Content-Type', 'text/plain')
        .send(rawPayload)
        .expect(200);

      assert.strictEqual(typeof response.body.handoff, 'boolean');
    });

    it('should handle JSON with tab character in body', async () => {
      const rawPayload = '{\n' +
        `"from": "whatsapp:+${testPhone}",\n` +
        '"body": "column1\t' +
        'column2"\n' +
        '}';

      const response = await studioWebhookRequest()
        .set('Content-Type', 'text/plain')
        .send(rawPayload)
        .expect(200);

      assert.strictEqual(typeof response.body.handoff, 'boolean');
    });
  });

  describe('POST /studio/bot-webhook - Edge cases', () => {
    it('should handle empty body field gracefully', async () => {
      const payload = {
        from: `whatsapp:+${testPhone}`,
        body: ''
      };

      const response = await studioWebhookRequest()
        .set('Content-Type', 'text/plain')
        .send(JSON.stringify(payload))
        .expect(200);

      // Should return a fallback reply for missing body
      assert.strictEqual(typeof response.body.reply, 'string');
    });

    it('should handle missing from field gracefully', async () => {
      const payload = {
        body: 'test message'
      };

      const response = await studioWebhookRequest()
        .set('Content-Type', 'text/plain')
        .send(JSON.stringify(payload))
        .expect(200);

      // Should return a fallback reply
      assert.strictEqual(typeof response.body.reply, 'string');
    });

    it('should handle completely invalid payload gracefully', async () => {
      const response = await studioWebhookRequest()
        .set('Content-Type', 'text/plain')
        .send('this is not json at all {{{')
        .expect(200);

      // Should return 200 with fallback (not 400/500)
      assert.strictEqual(typeof response.body.reply, 'string');
    });

    it('should handle URL-encoded form data', async () => {
      const response = await studioWebhookRequest()
        .set('Content-Type', 'text/plain')
        .send(`From=whatsapp:+${testPhone}&Body=test+message`)
        .expect(200);

      assert.strictEqual(typeof response.body.reply, 'string');
    });
  });

  describe('Response format', () => {
    it('should always return Studio-compatible response format', async () => {
      const payload = {
        from: `whatsapp:+${testPhone}`,
        body: '12345678'
      };

      const response = await studioWebhookRequest()
        .set('Content-Type', 'text/plain')
        .send(JSON.stringify(payload))
        .expect(200);

      // Verify response structure matches Studio requirements
      assert.ok('handoff' in response.body, 'response should have handoff field');
      assert.ok('reply' in response.body, 'response should have reply field');
      assert.ok('handoff_message' in response.body, 'response should have handoff_message field');
      
      assert.strictEqual(typeof response.body.handoff, 'boolean');
      assert.strictEqual(typeof response.body.reply, 'string');
      assert.ok(
        response.body.handoff_message === null || typeof response.body.handoff_message === 'string',
        'handoff_message should be null or string'
      );
    });
  });

  describe('Middleware ordering - bypasses global JSON parser', () => {
    /**
     * CRITICAL INTEGRATION TEST
     * 
     * This test verifies that /studio/bot-webhook completely bypasses the global
     * express.json() middleware. The middleware ordering in app.js must ensure
     * that Studio routes are mounted BEFORE express.json().
     * 
     * If this test fails with status 500 and a body-parser error, it means
     * the middleware ordering is wrong and needs to be fixed in app.js.
     */
    it('should not crash when Content-Type is application/json with malformed body (PRODUCTION BUG)', async () => {
      // This is the EXACT payload format that caused production errors:
      // body-parser would throw: "SyntaxError: Bad control character in string literal"
      const rawPayload = '{\n"from": "whatsapp:+972557700847",\n"body": "1234567\nAlen"\n}';

      const response = await studioWebhookRequest()
        .set('Content-Type', 'application/json')  // This is what Twilio sends
        .send(rawPayload)
        .expect(200);

      // Should return valid Studio response, NOT a body-parser error
      assert.strictEqual(typeof response.body.handoff, 'boolean');
      assert.ok(typeof response.body.reply === 'string');
      
      // Verify it's not an error response from body-parser
      assert.ok(!response.body.type || response.body.type !== 'entity.parse.failed',
        'Should not receive body-parser error');
    });

    it('should process message content correctly even with newlines', async () => {
      // Simulate Twilio Studio sending a multi-line message
      const rawPayload = '{\n"From": "whatsapp:+972557700847",\n"Body": "7654321\nמכסה למיכל דלק"\n}';

      const response = await studioWebhookRequest()
        .set('Content-Type', 'application/json')
        .send(rawPayload)
        .expect(200);

      // The message should be processed (not rejected as invalid)
      assert.strictEqual(typeof response.body.handoff, 'boolean');
      assert.ok(typeof response.body.reply === 'string');
      assert.ok(response.body.reply.length > 0, 'Should have a non-empty reply');
    });

    it('should handle other routes normally with JSON parsing', async () => {
      // This test ensures that OTHER routes still use express.json() normally
      // We test the /health endpoint which should work fine
      const response = await request(app)
        .get('/health')
        .expect(200);

      assert.strictEqual(response.body.status, 'healthy');
    });
  });
});

