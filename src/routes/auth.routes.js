/**
 * Auth Routes
 * 
 * Routes for agent authentication.
 */

import express from 'express';
import { login, getMe } from '../controllers/auth.controller.js';
import { requireAgentAuth } from '../middleware/agentAuth.js';

const router = express.Router();

// POST /auth/login - Agent login
router.post('/login', login);

// GET /auth/me - Get current agent profile (requires auth)
router.get('/me', requireAgentAuth, getMe);

export default router;

