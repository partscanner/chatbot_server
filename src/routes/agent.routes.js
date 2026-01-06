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

router.use(requireAgentAuth);

router.get('/agents', listAgents);
router.get('/conversations', listConversations);
router.get('/conversations/:id', getConversation);
router.get('/conversations/:id/messages', getMessages);
router.post('/conversations/:id/reply', sendReply);
router.patch('/conversations/:id/close', closeConversation);
router.patch('/conversations/:id/assign', assignConversation);
router.patch('/conversations/:id/workflow-status', updateWorkflowStatus);

export default router;
