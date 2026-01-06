import express from 'express';
import { login, getMe } from '../controllers/auth.controller.js';
import { requireAgentAuth } from '../middleware/agentAuth.js';

const router = express.Router();

router.post('/login', login);
router.get('/me', requireAgentAuth, getMe);

export default router;
