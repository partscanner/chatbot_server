/**
 * Studio Routes
 * 
 * HTTP endpoints for Twilio Studio integration.
 * 
 * Phase 1.1: Studio calls these endpoints to execute bot logic without
 * the bot sending WhatsApp messages directly (Studio handles that).
 * 
 * Phase 1.2: Added authentication (shared secret) and rate limiting.
 * 
 * Phase 1.3: CRITICAL FIX - Custom body parser for /bot-webhook
 * 
 * Twilio Studio sometimes sends JSON payloads where the "body" field contains
 * raw newline characters (not escaped as \n). This is invalid JSON and causes
 * express.json() to throw: "SyntaxError: Bad control character in string literal"
 * 
 * Example of problematic payload from production:
 * {
 *   "from": "whatsapp:+972545908505",
 *   "body": "9693967
 *   מכסה (פקק) למיכל דלק"
 * }
 * 
 * Solution: Use express.text() for this route and parse JSON manually with
 * a fallback that escapes raw newlines before parsing.
 */

import express from 'express';
import rateLimit from 'express-rate-limit';
import { handleStudioBotWebhookSafe } from '../controllers/studio.controller.js';
import { studioAuth } from '../middleware/studioAuth.js';

const router = express.Router();

/**
 * Custom text body parser for Studio webhook
 * 
 * We use express.text() instead of express.json() because Twilio sometimes
 * sends malformed JSON that crashes the standard JSON parser.
 * The controller will handle parsing manually.
 */
const studioTextParser = express.text({ type: '*/*', limit: '1mb' });

/**
 * Rate limiter for Studio webhook endpoint
 * 
 * Protects against abuse and infinite loops from Studio.
 * Config:
 * - Window: 60 seconds
 * - Max: 60 requests per IP per window
 * - Response: 429 with JSON error
 */
const studioLimiter = rateLimit({
  windowMs: 60 * 1000, // 60 seconds
  max: 60, // 60 requests per IP per window
  standardHeaders: true, // Return rate limit info in `RateLimit-*` headers
  legacyHeaders: false, // Disable `X-RateLimit-*` headers
  handler: (req, res) => {
    console.warn(`⚠️  [StudioWebhook] Rate limit exceeded for IP: ${req.ip}`);
    res.status(429).json({
      success: false,
      error: 'Too many requests',
      handoff: false
    });
  },
  // Log rate limit key generation for debugging
  keyGenerator: (req) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    console.log(`[StudioRateLimit] Generated key for IP: ${ip} (X-Forwarded-For: ${req.headers['x-forwarded-for'] || 'none'})`);
    return ip;
  },
  // Skip successful requests from rate limit counting (optional, commented out for now)
  // skipSuccessfulRequests: false,
  // Skip failed requests from rate limit counting (optional, commented out for now)
  // skipFailedRequests: false,
});

/**
 * POST /studio/bot-webhook
 * 
 * Main endpoint for Twilio Studio to invoke bot logic.
 * Studio sends user message, bot returns reply text + handoff flag.
 * 
 * Security (Phase 1.2):
 * - Shared-secret authentication via X-Studio-Secret header
 * - Rate limiting: 60 requests/minute per IP
 * 
 * Body Parsing (Phase 1.3):
 * - Uses custom text parser to handle malformed JSON from Twilio
 * - Controller parses JSON manually with fallback for raw newlines
 * 
 * Request headers:
 * - X-Studio-Secret: <secret> (required if STUDIO_WEBHOOK_SECRET is set)
 * 
 * Request body:
 * {
 *   "from": "whatsapp:+972557700847",
 *   "body": "user message text",
 *   "channel": "whatsapp",
 *   "studio_flow_sid": "FWxxxx",
 *   "studio_execution_sid": "FNxxxx",
 *   "conversation_sid": "CHxxxx"
 * }
 * 
 * Response:
 * {
 *   "success": true,
 *   "replyText": "bot reply",
 *   "language": "he",
 *   "handoff": false,
 *   "metadata": { ... }
 * }
 * 
 * Error responses:
 * - 403: Invalid/missing X-Studio-Secret
 * - 429: Rate limit exceeded
 * - 400: Bad payload (malformed JSON that can't be recovered)
 * - 500: Internal server error
 */
router.post('/bot-webhook', studioTextParser, studioLimiter, studioAuth, handleStudioBotWebhookSafe);

export default router;

