import express from 'express';
import { sendTestWhatsAppMessage } from '../controllers/debug.controller.js';

const router = express.Router();

/**
 * Debug routes for local testing
 * These endpoints should NOT be exposed in production
 */

/**
 * POST /debug/whatsapp-test
 * Send a test WhatsApp message without webhook dependency
 */
router.post('/whatsapp-test', sendTestWhatsAppMessage);

export default router;

