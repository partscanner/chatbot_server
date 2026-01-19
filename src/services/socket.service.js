import { Server } from 'socket.io';
import { verifyToken } from '../utils/jwt.js';
import Agent from '../models/Agent.js';
import { socketCorsConfig } from '../config/cors.js';

let io = null;

export function initializeSocketIO(httpServer) {
  io = new Server(httpServer, {
    cors: socketCorsConfig
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;

      if (!token) {
        console.log('[AgentSocket] Connection rejected: No token provided');
        return next(new Error('Authentication required'));
      }

      const decoded = verifyToken(token);
      if (!decoded) {
        console.log('[AgentSocket] Connection rejected: Invalid token');
        return next(new Error('Invalid or expired token'));
      }

      const agent = await Agent.findById(decoded.agentId);
      if (!agent) {
        console.log('[AgentSocket] Connection rejected: Agent not found');
        return next(new Error('Agent not found'));
      }

      if (!agent.isActive) {
        console.log('[AgentSocket] Connection rejected: Agent inactive');
        return next(new Error('Agent account is inactive'));
      }

      socket.data.agentId = agent._id;
      socket.data.agentEmail = agent.email;

      console.log(`[AgentSocket] ✅ Agent authenticated: ${agent.email}`);
      next();

    } catch (error) {
      console.error('[AgentSocket] Authentication error:', error);
      next(new Error('Authentication error'));
    }
  });

  io.on('connection', (socket) => {
    const agentEmail = socket.data.agentEmail;
    console.log(`[AgentSocket] Agent connected: ${agentEmail} (${socket.id})`);

    socket.join('agents');

    socket.on('agent:join', (data) => {
      console.log(`[AgentSocket] Agent ${agentEmail} joined with data:`, data);
      socket.emit('agent:joined', { success: true });
    });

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

    socket.on('disconnect', (reason) => {
      console.log(`[AgentSocket] Agent disconnected: ${agentEmail} (${socket.id}) - ${reason}`);
    });
  });

  console.log('✅ Socket.IO initialized for agent dashboard');

  return io;
}

export function getSocketIO() {
  return io;
}

// Defensive: normalize workflowStatus for legacy conversations (defaults to 'new')
function normalizeConversation(conversation) {
  if (!conversation) return conversation;
  
  const normalized = { ...conversation };
  
  if (normalized.workflowStatus === null || normalized.workflowStatus === undefined) {
    console.warn(`[AgentSocket] ⚠️  Conversation ${conversation._id} has undefined workflowStatus, defaulting to 'new'`);
    normalized.workflowStatus = 'new';
  }
  
  if (conversation.automation) {
    normalized.automation = conversation.automation;
  }
  
  return normalized;
}

export function emitConversationNew(conversation, requestId = null) {
  if (io) {
    const normalized = normalizeConversation(conversation);
    const payload = { conversation: normalized };
    
    if (requestId) {
      payload.meta = { ...(payload.meta || {}), requestId };
    }
    
    console.log(`[AgentSocket] Emitting conversation:new for: ${conversation._id}`);
    io.to('agents').emit('conversation:new', payload);
  }
}

export function emitConversationUpdated(conversation, requestId = null) {
  if (io) {
    const normalized = normalizeConversation(conversation);
    const payload = { conversation: normalized };
    
    if (requestId) {
      payload.meta = { ...(payload.meta || {}), requestId };
    }
    
    console.log(`[AgentSocket] Emitting conversation:updated for: ${conversation._id}`);
    io.to('agents').emit('conversation:updated', payload);
  }
}

export function emitMessageNew(conversationId, message, requestId = null) {
  if (io) {
    const payload = { conversationId, message };
    
    if (requestId) {
      payload.meta = { ...(payload.meta || {}), requestId };
    }
    
    console.log(`[AgentSocket] Emitting message:new for conversation: ${conversationId}`);
    io.to('agents').emit('message:new', payload);
  }
}

export function emitPreHandoffResult(conversationId, preHandoffData, requestId = null) {
  if (io) {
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
