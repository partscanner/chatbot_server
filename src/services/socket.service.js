/**
 * Socket.IO Service
 * 
 * Handles real-time updates for the agent dashboard via Socket.IO.
 * 
 * Events:
 * - From client: agent:join, agent:subscribeConversation, agent:unsubscribeConversation
 * - From server: conversation:new, conversation:updated, message:new
 */

import { Server } from 'socket.io';
import { verifyToken } from '../utils/jwt.js';
import Agent from '../models/Agent.js';
import { socketCorsConfig } from '../config/cors.js';

let io = null;

/**
 * Initialize Socket.IO server
 * @param {object} httpServer - HTTP server instance
 * @returns {object} Socket.IO server instance
 */
export function initializeSocketIO(httpServer) {
  // Use centralized CORS configuration for consistency with Express REST API
  io = new Server(httpServer, {
    cors: socketCorsConfig
  });

  // Authentication middleware
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;

      if (!token) {
        console.log('[AgentSocket] Connection rejected: No token provided');
        return next(new Error('Authentication required'));
      }

      // Verify JWT token
      const decoded = verifyToken(token);
      if (!decoded) {
        console.log('[AgentSocket] Connection rejected: Invalid token');
        return next(new Error('Invalid or expired token'));
      }

      // Load agent
      const agent = await Agent.findById(decoded.agentId);
      if (!agent) {
        console.log('[AgentSocket] Connection rejected: Agent not found');
        return next(new Error('Agent not found'));
      }

      if (!agent.isActive) {
        console.log('[AgentSocket] Connection rejected: Agent inactive');
        return next(new Error('Agent account is inactive'));
      }

      // Attach agent data to socket
      socket.data.agentId = agent._id;
      socket.data.agentEmail = agent.email;

      console.log(`[AgentSocket] ✅ Agent authenticated: ${agent.email}`);
      next();

    } catch (error) {
      console.error('[AgentSocket] Authentication error:', error);
      next(new Error('Authentication error'));
    }
  });

  // Connection handler
  io.on('connection', (socket) => {
    const agentEmail = socket.data.agentEmail;
    console.log(`[AgentSocket] Agent connected: ${agentEmail} (${socket.id})`);

    // Join agent to global "agents" room for broadcasts
    socket.join('agents');

    // Handle agent:join event
    socket.on('agent:join', (data) => {
      console.log(`[AgentSocket] Agent ${agentEmail} joined with data:`, data);
      // Agent already in "agents" room, just acknowledge
      socket.emit('agent:joined', { success: true });
    });

    // Handle agent:subscribeConversation event
    socket.on('agent:subscribeConversation', (data) => {
      const { conversationId } = data;
      console.log(`[AgentSocket] Agent ${agentEmail} subscribing to conversation: ${conversationId}`);
      
      if (conversationId) {
        socket.join(`conversation:${conversationId}`);
        socket.emit('agent:subscribed', { conversationId, success: true });
      } else {
        socket.emit('agent:subscribed', { success: false, error: 'conversationId required' });
      }
    });

    // Handle agent:unsubscribeConversation event
    socket.on('agent:unsubscribeConversation', (data) => {
      const { conversationId } = data;
      console.log(`[AgentSocket] Agent ${agentEmail} unsubscribing from conversation: ${conversationId}`);
      
      if (conversationId) {
        socket.leave(`conversation:${conversationId}`);
        socket.emit('agent:unsubscribed', { conversationId, success: true });
      } else {
        socket.emit('agent:unsubscribed', { success: false, error: 'conversationId required' });
      }
    });

    // Handle disconnect
    socket.on('disconnect', (reason) => {
      console.log(`[AgentSocket] Agent disconnected: ${agentEmail} (${socket.id}) - ${reason}`);
    });
  });

  console.log('✅ Socket.IO initialized for agent dashboard');

  return io;
}

/**
 * Get Socket.IO server instance
 * @returns {object|null} Socket.IO server instance
 */
export function getSocketIO() {
  return io;
}

/**
 * Normalize conversation object to ensure workflowStatus is always present
 * Defensive normalization for legacy conversations that may not have the field
 * Phase 3: Also include automation flags for agent dashboard filtering
 * 
 * @param {object} conversation - Conversation object
 * @returns {object} Normalized conversation with workflowStatus and automation guaranteed
 */
function normalizeConversation(conversation) {
  if (!conversation) return conversation;
  
  // Defensive: Ensure workflowStatus is always present (defaults to 'new' for legacy docs)
  const normalized = { ...conversation };
  
  if (normalized.workflowStatus === null || normalized.workflowStatus === undefined) {
    console.warn(`[AgentSocket] ⚠️  Conversation ${conversation._id} has undefined workflowStatus, defaulting to 'new'`);
    normalized.workflowStatus = 'new';
  }
  
  // Phase 3: Include automation flags if present (for easy agent dashboard filtering)
  if (conversation.automation) {
    normalized.automation = conversation.automation;
  }
  
  return normalized;
}

/**
 * Emit conversation:new event to all agents
 * @param {object} conversation - Conversation object
 * @param {string} requestId - Optional request correlation ID
 */
export function emitConversationNew(conversation, requestId = null) {
  if (io) {
    const normalized = normalizeConversation(conversation);
    const payload = { conversation: normalized };
    
    // Include requestId as optional metadata if provided (merge with existing meta)
    if (requestId) {
      payload.meta = { ...(payload.meta || {}), requestId };
    }
    
    console.log(`[AgentSocket] Emitting conversation:new for: ${conversation._id}`);
    io.to('agents').emit('conversation:new', payload);
  }
}

/**
 * Emit conversation:updated event to all agents
 * @param {object} conversation - Conversation object
 * @param {string} requestId - Optional request correlation ID
 */
export function emitConversationUpdated(conversation, requestId = null) {
  if (io) {
    const normalized = normalizeConversation(conversation);
    const payload = { conversation: normalized };
    
    // Include requestId as optional metadata if provided (merge with existing meta)
    if (requestId) {
      payload.meta = { ...(payload.meta || {}), requestId };
    }
    
    console.log(`[AgentSocket] Emitting conversation:updated for: ${conversation._id}`);
    io.to('agents').emit('conversation:updated', payload);
  }
}

/**
 * Emit message:new event to all agents
 * @param {string} conversationId - Conversation ID
 * @param {object} message - Message object
 * @param {string} requestId - Optional request correlation ID
 */
export function emitMessageNew(conversationId, message, requestId = null) {
  if (io) {
    const payload = { conversationId, message };
    
    // Include requestId as optional metadata if provided (merge with existing meta)
    if (requestId) {
      payload.meta = { ...(payload.meta || {}), requestId };
    }
    
    console.log(`[AgentSocket] Emitting message:new for conversation: ${conversationId}`);
    io.to('agents').emit('message:new', payload);
  }
}

/**
 * Emit pre-handoff automation result to agents
 * @param {string} conversationId - Conversation ID
 * @param {Object} preHandoffData - Pre-handoff data with status/results
 * @param {string} requestId - Optional request correlation ID
 */
export function emitPreHandoffResult(conversationId, preHandoffData, requestId = null) {
  if (io) {
    // Emit conversation:n8n_results event with enhanced badge data
    const payload = {
      conversationId,
      status: preHandoffData.status,
      results: preHandoffData.results || [],
      urls: preHandoffData.urls || [],
      resultsCount: preHandoffData.resultsCount || 0,
      urlsCount: (preHandoffData.urls || []).length,
      errorCode: preHandoffData.errorCode,
      errorMessage: preHandoffData.errorMessage,
      customerNotified: preHandoffData.customerNotified || false,
      customerMessageKey: preHandoffData.customerMessageKey || null,
      normalized: preHandoffData.normalized || null,
    };
    
    // Include requestId as optional metadata if provided (merge with existing meta)
    if (requestId) {
      payload.meta = { ...(payload.meta || {}), requestId };
    }
    
    console.log(`[AgentSocket] Emitting conversation:n8n_results for: ${conversationId}`);
    console.log(`[AgentSocket]    Status: ${preHandoffData.status}`);
    console.log(`[AgentSocket]    Results: ${payload.resultsCount}, URLs: ${payload.urlsCount}`);
    console.log(`[AgentSocket]    Customer notified: ${payload.customerNotified}`);
    if (payload.normalized) {
      console.log(`[AgentSocket]    Normalized searchline: "${payload.normalized.searchline}"`);
      console.log(`[AgentSocket]    Normalized car_type: "${payload.normalized.car_type}"`);
    }
    
    io.to('agents').emit('conversation:n8n_results', payload);
  }
}

export default {
  initializeSocketIO,
  getSocketIO,
  emitConversationNew,
  emitConversationUpdated,
  emitMessageNew,
  emitPreHandoffResult
};

