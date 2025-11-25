/**
 * Agent Authentication Middleware
 * 
 * Protects agent-facing API endpoints with JWT authentication.
 */

import { verifyToken, extractTokenFromHeader } from '../utils/jwt.js';
import Agent from '../models/Agent.js';

/**
 * Middleware to require agent authentication via JWT
 * Attaches authenticated agent to req.agent
 */
export async function requireAgentAuth(req, res, next) {
  try {
    // Extract token from Authorization header
    const authHeader = req.headers.authorization;
    const token = extractTokenFromHeader(authHeader);

    if (!token) {
      console.log('[AgentAuth] No token provided');
      return res.status(401).json({
        success: false,
        error: 'Authentication required'
      });
    }

    // Verify token
    const decoded = verifyToken(token);
    if (!decoded) {
      console.log('[AgentAuth] Invalid or expired token');
      return res.status(401).json({
        success: false,
        error: 'Invalid or expired token'
      });
    }

    // Load agent from database
    const agent = await Agent.findById(decoded.agentId);
    if (!agent) {
      console.log('[AgentAuth] Agent not found:', decoded.agentId);
      return res.status(401).json({
        success: false,
        error: 'Agent not found'
      });
    }

    if (!agent.isActive) {
      console.log('[AgentAuth] Agent is inactive:', decoded.agentId);
      return res.status(403).json({
        success: false,
        error: 'Agent account is inactive'
      });
    }

    // Attach agent to request
    req.agent = agent;
    console.log(`[AgentAuth] ✅ Agent authenticated: ${agent.email}`);
    
    next();
  } catch (error) {
    console.error('[AgentAuth] Error in authentication middleware:', error);
    return res.status(500).json({
      success: false,
      error: 'Authentication error'
    });
  }
}

export default {
  requireAgentAuth
};

