import Agent from '../models/Agent.js';
import { generateToken } from '../utils/jwt.js';

export async function login(req, res) {
  try {
    const { email, password } = req.body;

    console.log(`[AgentAuth] Login attempt for: ${email}`);

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Email and password are required'
      });
    }

    // Explicitly select passwordHash (excluded by default)
    const agent = await Agent.findOne({ email: email.toLowerCase() })
      .select('+passwordHash');

    if (!agent) {
      console.log(`[AgentAuth] Agent not found: ${email}`);
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password'
      });
    }

    if (!agent.isActive) {
      console.log(`[AgentAuth] Inactive agent attempted login: ${email}`);
      return res.status(403).json({
        success: false,
        error: 'Agent account is inactive'
      });
    }

    const isPasswordValid = await agent.comparePassword(password);
    if (!isPasswordValid) {
      console.log(`[AgentAuth] Invalid password for: ${email}`);
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password'
      });
    }

    const token = generateToken({
      agentId: agent._id,
      email: agent.email,
      role: agent.role
    });

    console.log(`[AgentAuth] ✅ Login successful for: ${email}`);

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

export async function getMe(req, res) {
  try {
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
