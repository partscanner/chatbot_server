/**
 * Auth Controller
 * 
 * Handles agent authentication: login and profile retrieval.
 */

import Agent from '../models/Agent.js';
import { generateToken } from '../utils/jwt.js';

/**
 * Agent login
 * POST /auth/login
 * 
 * Body: { email, password }
 * Response: { success: true, token, agent: { id, name, email, role } }
 */
export async function login(req, res) {
  try {
    const { email, password } = req.body;

    console.log(`[AgentAuth] Login attempt for: ${email}`);

    // Validate input
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Email and password are required'
      });
    }

    // Find agent (explicitly select passwordHash for comparison)
    const agent = await Agent.findOne({ email: email.toLowerCase() })
      .select('+passwordHash');

    if (!agent) {
      console.log(`[AgentAuth] Agent not found: ${email}`);
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password'
      });
    }

    // Check if agent is active
    if (!agent.isActive) {
      console.log(`[AgentAuth] Inactive agent attempted login: ${email}`);
      return res.status(403).json({
        success: false,
        error: 'Agent account is inactive'
      });
    }

    // Verify password
    const isPasswordValid = await agent.comparePassword(password);
    if (!isPasswordValid) {
      console.log(`[AgentAuth] Invalid password for: ${email}`);
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password'
      });
    }

    // Generate JWT token
    const token = generateToken({
      agentId: agent._id,
      email: agent.email,
      role: agent.role
    });

    console.log(`[AgentAuth] ✅ Login successful for: ${email}`);

    // Return token and agent profile
    return res.status(200).json({
      success: true,
      token,
      agent: agent.toPublicProfile()
    });

  } catch (error) {
    console.error('[AgentAuth] Error in login:', error);
    return res.status(500).json({
      success: false,
      error: 'Login failed'
    });
  }
}

/**
 * Get current agent profile
 * GET /auth/me
 * 
 * Requires: Authorization header with valid JWT
 * Response: { success: true, agent: { id, name, email, role } }
 */
export async function getMe(req, res) {
  try {
    // Agent is already attached to req by requireAgentAuth middleware
    const agent = req.agent;

    console.log(`[AgentAuth] Profile requested by: ${agent.email}`);

    return res.status(200).json({
      success: true,
      agent: agent.toPublicProfile()
    });

  } catch (error) {
    console.error('[AgentAuth] Error in getMe:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to get agent profile'
    });
  }
}

export default {
  login,
  getMe
};

