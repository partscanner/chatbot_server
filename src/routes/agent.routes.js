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
  closeConversation,
  listAgents,
  assignConversation,
  updateWorkflowStatus
} from '../controllers/agent.controller.js';

const router = express.Router();

// All routes require agent authentication
router.use(requireAgentAuth);

/**
 * GET /agent/agents - List all active agents
 * 
 * Returns all agents where isActive: true
 * Used by frontend to populate agent assignment dropdown
 * Response format: { success: true, items: [{ id, name, email, role, isActive }] }
 */
router.get('/agents', listAgents);

/**
 * GET /agent/conversations - List conversations with pagination
 * 
 * Query params:
 * - status: 'open' or 'closed' (default: 'open')
 * - workflowStatus: 'new' | 'in_progress' | 'no_answer' | 'won' | 'lost' (optional)
 * - page, pageSize: pagination
 * - agentId: filter by assigned agent ObjectId
 * - mine: if 'true', filter by current authenticated agent
 * 
 * Workflow Status Filter Logic:
 * - workflowStatus 'new' | 'in_progress' | 'no_answer': forces status='open'
 * - workflowStatus 'won' | 'lost': ignores status param entirely
 * - No workflowStatus: uses status param as before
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

/**
 * PATCH /agent/conversations/:id/assign - Assign/unassign conversation to agent
 * 
 * Body: { assignedAgentId: ObjectId | null }
 * - If assignedAgentId is valid, assigns conversation to that agent
 * - If assignedAgentId is null/missing, unassigns (clears assignment)
 * 
 * Also accepts { agentId } for backward compatibility.
 */
router.patch('/conversations/:id/assign', assignConversation);

/**
 * PATCH /agent/conversations/:id/workflow-status - Update workflow status
 * 
 * Body: { workflowStatus: 'in_progress' | 'won' | 'lost' }
 * 
 * - 'in_progress': Only changes workflowStatus (e.g., reactivate from no_answer)
 * - 'won': Mark as won and close conversation (user returns to bot mode)
 * - 'lost': Mark as lost and close conversation (user returns to bot mode)
 * 
 * Note: 'new' and 'no_answer' are system-managed statuses and cannot be set manually.
 */
router.patch('/conversations/:id/workflow-status', updateWorkflowStatus);

export default router;

