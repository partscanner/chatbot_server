// Twilio Studio webhook endpoints
// Uses express.text() instead of express.json() for malformed JSON handling

import express from 'express';
import rateLimit from 'express-rate-limit';
import { handleStudioBotWebhookSafe } from '../controllers/studio.controller.js';
import { studioAuth } from '../middleware/studioAuth.js';

const router = express.Router();

// Twilio sends malformed JSON (raw newlines) - parse manually in controller
const studioTextParser = express.text({ type: '*/*', limit: '1mb' });

const studioLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    console.warn(`⚠️  [StudioWebhook] Rate limit exceeded for IP: ${req.ip}`);
    res.status(429).json({
      success: false,
      error: 'Too many requests',
      handoff: false
    });
  },
  keyGenerator: (req) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    console.log(`[StudioRateLimit] Generated key for IP: ${ip} (X-Forwarded-For: ${req.headers['x-forwarded-for'] || 'none'})`);
    return ip;
  },
});

router.post('/bot-webhook', studioTextParser, studioLimiter, studioAuth, handleStudioBotWebhookSafe);

export default router;
