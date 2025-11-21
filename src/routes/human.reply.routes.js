/**
 * Human Reply Routes
 * 
 * HTTP endpoints for human agents to send replies and view conversations.
 * Used by the internal agent UI when sessions are in HUMAN mode.
 */

import { Router } from 'express';
import { sendHumanReply, getConversationHistory } from '../controllers/human.reply.controller.js';
import { adminAuth } from '../middleware/adminAuth.js';

const router = Router();

/**
 * Send a reply from human agent
 * POST /api/human/reply
 * 
 * Body: {
 *   "to": "whatsapp:+972501234567" or "972501234567",
 *   "message": "Your reply text here"
 * }
 * 
 * Protected by adminAuth middleware (requires X-Admin-Token header or dev mode)
 */
router.post('/reply', adminAuth, sendHumanReply);

/**
 * Get conversation history for a user
 * GET /api/human/conversation/:phone
 * 
 * Returns:
 * - User info
 * - Session state and mode
 * - Part request details
 * - Message history
 * 
 * Protected by adminAuth middleware
 */
router.get('/conversation/:phone', adminAuth, getConversationHistory);

export default router;

