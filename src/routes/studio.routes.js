/**
 * Studio Routes
 * 
 * HTTP endpoints for Twilio Studio integration.
 * 
 * Phase 1.1: Studio calls these endpoints to execute bot logic without
 * the bot sending WhatsApp messages directly (Studio handles that).
 * 
 * Phase 1.2: Added authentication (shared secret) and rate limiting.
 */

import express from 'express';
import rateLimit from 'express-rate-limit';
import { handleStudioBotWebhook } from '../controllers/studio.controller.js';
import { studioAuth } from '../middleware/studioAuth.js';

const router = express.Router();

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
 * - 400: Missing required fields
 * - 500: Internal server error
 */
router.post('/bot-webhook', studioLimiter, studioAuth, handleStudioBotWebhook);

export default router;

