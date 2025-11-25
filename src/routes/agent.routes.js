/**
 * Agent Routes
 * 
 * Routes for agent dashboard API endpoints.
 * All routes require agent authentication.
 */

import express from 'express';
import { requireAgentAuth } from '../middleware/agentAuth.js';
import {
  listConversations,
  getConversation,
  getMessages,
  sendReply,
  closeConversation
} from '../controllers/agent.controller.js';

const router = express.Router();

// All routes require agent authentication
router.use(requireAgentAuth);

/**
 * GET /agent/conversations - List conversations with pagination
 * 
 * Returns a paginated list of conversations.
 * Response format: { success: true, items: [...], page: 1, pageSize: 20, total: 42 }
 * 
 * NOTE: The conversations array is under the key "items" (not "conversations").
 * See agent.controller.js for full API documentation.
 */
router.get('/conversations', listConversations);

// GET /agent/conversations/:id - Get conversation details
router.get('/conversations/:id', getConversation);

// GET /agent/conversations/:id/messages - Get messages for conversation
router.get('/conversations/:id/messages', getMessages);

// POST /agent/conversations/:id/reply - Send reply from agent
router.post('/conversations/:id/reply', sendReply);

// PATCH /agent/conversations/:id/close - Close conversation
router.patch('/conversations/:id/close', closeConversation);

export default router;

