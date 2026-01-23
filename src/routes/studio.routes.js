// Twilio sends malformed JSON (raw newlines) - parse as text, not JSON

import express from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { handleStudioBotWebhookSafe } from '../controllers/studio.controller.js';
import { studioAuth } from '../middleware/studioAuth.js';

const router = express.Router();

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
  keyGenerator: ipKeyGenerator,
});

router.post('/bot-webhook', studioTextParser, studioLimiter, studioAuth, handleStudioBotWebhookSafe);

export default router;
