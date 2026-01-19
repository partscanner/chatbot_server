import mongoose from 'mongoose';
import Conversation from '../models/Conversation.js';
import ConversationMessage from '../models/ConversationMessage.js';
import User from '../models/User.js';
import Agent from '../models/Agent.js';
import { sendAgentReply } from '../services/agent.messaging.service.js';

// Defensive: normalize workflowStatus for legacy conversations
async function getPopulatedConversation(conversationId) {
  const conversation = await Conversation.findById(conversationId)
    .populate('userId', 'phone language')
    .populate('assignedAgent', '_id name email role')
    .lean();
  
  if (conversation && (conversation.workflowStatus === null || conversation.workflowStatus === undefined)) {
    console.warn(`[AgentAPI] ⚠️  Conversation ${conversation._id} has undefined workflowStatus, defaulting to 'new'`);
    conversation.workflowStatus = 'new';
  }
  
  return conversation;
}

export async function listConversations(req, res) {
  try {
    const status = req.query.status || 'open';
    const { workflowStatus } = req.query;
    const page = parseInt(req.query.page || '1', 10);
    const pageSize = Math.min(parseInt(req.query.pageSize || '20', 10), 100);
    const { agentId, mine } = req.query;
    
    console.log(`[AgentAPI] Listing conversations - status: ${status}, workflowStatus: ${workflowStatus || 'any'}, page: ${page}, pageSize: ${pageSize}, agentId: ${agentId || 'none'}, mine: ${mine || 'false'}`);

    const validWorkflowStatuses = ['new', 'in_progress', 'no_answer', 'won', 'lost'];
    if (workflowStatus && !validWorkflowStatuses.includes(workflowStatus)) {
      return res.status(400).json({
        success: false,
        error: `Invalid workflowStatus. Must be one of: ${validWorkflowStatuses.join(', ')}`
      });
    }

    const query = {};
    
    if (workflowStatus) {
      if (['new', 'in_progress', 'no_answer'].includes(workflowStatus)) {
        query.status = 'open';
        query.workflowStatus = workflowStatus;
        console.log(`[AgentAPI] Filtering by workflowStatus=${workflowStatus} (forced status=open)`);
      } else if (['won', 'lost'].includes(workflowStatus)) {
        query.workflowStatus = workflowStatus;
        console.log(`[AgentAPI] Filtering by workflowStatus=${workflowStatus} (ignoring status param)`);
      }
    } else {
      if (!['open', 'closed'].includes(status)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid status. Must be "open" or "closed"'
        });
      }
      query.status = status;
    }
    
    if (agentId) {
      if (!mongoose.Types.ObjectId.isValid(agentId)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid agentId. Must be a valid ObjectId'
        });
      }
      query.assignedAgent = agentId;
      console.log(`[AgentAPI] Filtering by agentId: ${agentId}`);
    } else if (mine === 'true') {
      query.assignedAgent = req.agent._id;
      console.log(`[AgentAPI] Filtering by mine (agent: ${req.agent._id})`);
    }
    
    const skip = (page - 1) * pageSize;
    
    const [items, total] = await Promise.all([
      Conversation.find(query)
        .sort({ lastMessageAt: -1 })
        .skip(skip)
        .limit(pageSize)
        .populate('userId', 'phone language')
        .populate('assignedAgent', '_id name email role')
        .lean(),
      Conversation.countDocuments(query)
    ]);

    console.log(`[AgentAPI] Found ${items.length} conversations (total: ${total})`);

    // Defensive: normalize fields for legacy conversations
    for (const conversation of items) {
      if (conversation.workflowStatus === null || conversation.workflowStatus === undefined) {
        console.warn(`[AgentAPI] ⚠️  Conversation ${conversation._id} has undefined workflowStatus, defaulting to 'new'`);
        conversation.workflowStatus = 'new';
      }
      
      if (conversation.lastMessageDirection === null || conversation.lastMessageDirection === undefined) {
        console.warn(`[AgentAPI] ⚠️  Conversation ${conversation._id} has undefined lastMessageDirection, deriving from messages`);
        
        const lastMessage = await ConversationMessage.findOne({
          conversationId: conversation._id
        }).sort({ createdAt: -1 }).lean();
        
        if (lastMessage) {
          conversation.lastMessageDirection = lastMessage.direction;
          console.log(`[AgentAPI] 📊 Derived lastMessageDirection='${lastMessage.direction}' from last message`);
        } else {
          conversation.lastMessageDirection = 'inbound';
          console.log(`[AgentAPI] 📊 No messages found, defaulting to 'inbound'`);
        }
      }
    }

    return res.status(200).json({
      success: true,
      items,
      page,
      pageSize,
      total
    });

  } catch (error) {
    console.error('[AgentAPI] Error listing conversations:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to list conversations'
    });
  }
}

export async function getConversation(req, res) {
  try {
    const conversationId = req.params.id;
    
    console.log(`[AgentAPI] Getting conversation: ${conversationId}`);

    const conversation = await Conversation.findById(conversationId)
      .populate('userId', 'phone language lastPlate lastVehicle')
      .populate('assignedAgent', '_id name email role')
      .lean();

    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    // Defensive: normalize workflowStatus for legacy conversations
    if (conversation.workflowStatus === null || conversation.workflowStatus === undefined) {
      console.warn(`[AgentAPI] ⚠️  Conversation ${conversation._id} has undefined workflowStatus, defaulting to 'new'`);
      conversation.workflowStatus = 'new';
    }

    console.log(`[AgentAPI] Found conversation for user: ${conversation.userPhone}`);

    return res.status(200).json({
      success: true,
      conversation
    });

  } catch (error) {
    console.error('[AgentAPI] Error getting conversation:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to get conversation'
    });
  }
}

export async function getMessages(req, res) {
  try {
    const conversationId = req.params.id;
    const before = req.query.before;
    const limit = Math.min(parseInt(req.query.limit || '50', 10), 100);
    
    console.log(`[AgentAPI] Getting messages for conversation: ${conversationId}`);

    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    const query = { conversationId };
    
    if (before) {
      query.createdAt = { $lt: new Date(before) };
    }

    const messages = await ConversationMessage.find(query)
      .sort({ createdAt: 1 })
      .limit(limit)
      .populate('userId', 'phone')
      .populate('agentId', 'name email')
      .lean();

    console.log(`[AgentAPI] Found ${messages.length} messages`);

    return res.status(200).json({
      success: true,
      messages
    });

  } catch (error) {
    console.error('[AgentAPI] Error getting messages:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to get messages'
    });
  }
}

export async function sendReply(req, res) {
  try {
    const conversationId = req.params.id;
    const { text } = req.body;
    const agent = req.agent;
    
    console.log(`[AgentAPI] Agent ${agent.email} sending reply to conversation: ${conversationId}`);

    if (!text || !text.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Message text is required'
      });
    }

    const conversation = await Conversation.findById(conversationId)
      .populate('userId', 'phone');

    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    if (conversation.status !== 'open') {
      return res.status(400).json({
        success: false,
        error: 'Cannot reply to closed conversation'
      });
    }

    const sendResult = await sendAgentReply(conversation.userPhone, text);

    if (!sendResult.success) {
      console.error('[AgentAPI] Failed to send WhatsApp message:', sendResult.error);
      return res.status(500).json({
        success: false,
        error: 'Failed to send WhatsApp message'
      });
    }

    const message = await ConversationMessage.create({
      conversationId: conversation._id,
      direction: 'outbound',
      text: text.trim(),
      userId: conversation.userId,
      agentId: agent._id
    });

    const now = new Date();

    conversation.lastMessageAt = now;
    conversation.lastOutboundAt = now;
    conversation.lastMessagePreview = text.trim().substring(0, 100);
    conversation.lastMessageDirection = 'outbound';
    conversation.unreadCount = 0;
    
    // First agent reply transitions from 'new' to 'in_progress'
    if (conversation.workflowStatus === 'new') {
      conversation.workflowStatus = 'in_progress';
      conversation.firstAgentReplyAt = now;
      console.log(`[AgentAPI] 📊 First agent reply - workflowStatus: 'new' → 'in_progress'`);
    }
    
    await conversation.save();

    console.log(`[AgentAPI] ✅ Reply sent successfully`);
    console.log(`[AgentAPI] 📊 Updated conversation: lastMessageDirection='outbound', unreadCount=0, workflowStatus=${conversation.workflowStatus}`);

    const io = req.app.get('io');
    if (io) {
      io.to('agents').emit('message:new', {
        conversationId: conversation._id,
        message: await ConversationMessage.findById(message._id)
          .populate('userId', 'phone')
          .populate('agentId', 'name email')
          .lean()
      });

      io.to('agents').emit('conversation:updated', {
        conversation: await getPopulatedConversation(conversation._id)
      });
    }

    return res.status(200).json({
      success: true,
      message: await ConversationMessage.findById(message._id)
        .populate('userId', 'phone')
        .populate('agentId', 'name email')
        .lean()
    });

  } catch (error) {
    console.error('[AgentAPI] Error sending reply:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to send reply'
    });
  }
}

export async function closeConversation(req, res) {
  try {
    const conversationId = req.params.id;
    const agent = req.agent;
    
    console.log(`[AgentAPI] Agent ${agent.email} closing conversation: ${conversationId}`);

    const conversation = await Conversation.findById(conversationId)
      .populate('userId');

    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    if (conversation.status === 'closed') {
      return res.status(400).json({
        success: false,
        error: 'Conversation is already closed'
      });
    }

    conversation.status = 'closed';
    conversation.unreadCount = 0;
    await conversation.save();

    console.log(`[AgentAPI] Conversation closed: conversationId=${conversation._id}, userId=${conversation.userId._id}`);

    // Return user to bot mode
    const user = conversation.userId;
    user.mode = 'bot';
    user.state = 'idle';
    user.partDescription = null;
    
    await user.save();

    console.log(`[AgentAPI] ✅ User reset to bot mode: userId=${user._id}, phone=${user.phone}`);

    const io = req.app.get('io');
    if (io) {
      io.to('agents').emit('conversation:updated', {
        conversation: await getPopulatedConversation(conversation._id)
      });
    }

    return res.status(200).json({
      success: true,
      conversation: await getPopulatedConversation(conversation._id)
    });

  } catch (error) {
    console.error('[AgentAPI] Error closing conversation:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to close conversation'
    });
  }
}

export async function listAgents(req, res) {
  try {
    console.log('[AgentAPI] Listing active agents');

    const agents = await Agent.find({ isActive: true })
      .select('_id name email role isActive')
      .sort({ name: 1 })
      .lean();

    const items = agents.map(agent => ({
      id: agent._id,
      name: agent.name,
      email: agent.email,
      role: agent.role,
      isActive: agent.isActive
    }));

    console.log(`[AgentAPI] Found ${items.length} active agents`);

    return res.status(200).json({
      success: true,
      items
    });

  } catch (error) {
    console.error('[AgentAPI] Error listing agents:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to list agents'
    });
  }
}

export async function assignConversation(req, res) {
  try {
    const conversationId = req.params.id;
    const assignedAgentId = req.body.assignedAgentId !== undefined 
      ? req.body.assignedAgentId 
      : req.body.agentId;
    const currentAgent = req.agent;
    
    console.log(`[AgentAPI] Agent ${currentAgent.email} assigning conversation ${conversationId}`);
    console.log(`[AgentAPI] Request body:`, JSON.stringify(req.body));
    console.log(`[AgentAPI] Resolved assignedAgentId: ${assignedAgentId === null ? 'null' : (assignedAgentId || 'undefined')}`);

    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid conversation ID'
      });
    }

    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    console.log(`[AgentAPI] Current assignedAgent: ${conversation.assignedAgent || 'null'}`);

    if (assignedAgentId === null || assignedAgentId === undefined || assignedAgentId === '') {
      conversation.assignedAgent = null;
      console.log(`[AgentAPI] Unassigning conversation ${conversationId}`);
    } else {
      if (!mongoose.Types.ObjectId.isValid(assignedAgentId)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid assignedAgentId. Must be a valid ObjectId or null'
        });
      }

      const targetAgent = await Agent.findById(assignedAgentId);
      if (!targetAgent) {
        return res.status(404).json({
          success: false,
          error: 'Agent not found'
        });
      }

      if (!targetAgent.isActive) {
        return res.status(400).json({
          success: false,
          error: 'Cannot assign to inactive agent'
        });
      }

      conversation.assignedAgent = assignedAgentId;
      console.log(`[AgentAPI] Assigning conversation ${conversationId} to agent ${targetAgent.email}`);
    }

    await conversation.save();
    console.log(`[AgentAPI] Conversation saved. New assignedAgent: ${conversation.assignedAgent || 'null'}`);

    const populatedConversation = await getPopulatedConversation(conversationId);

    const io = req.app.get('io');
    if (io) {
      io.to('agents').emit('conversation:updated', {
        conversation: populatedConversation
      });
      console.log(`[AgentAPI] Emitted conversation:updated socket event`);
    }

    console.log(`[AgentAPI] ✅ Conversation assignment updated successfully`);
    console.log(`[AgentAPI] Response assignedAgent:`, populatedConversation.assignedAgent || 'null');

    return res.status(200).json({
      success: true,
      conversation: populatedConversation
    });

  } catch (error) {
    console.error('[AgentAPI] Error assigning conversation:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to assign conversation'
    });
  }
}

export async function updateWorkflowStatus(req, res) {
  try {
    const conversationId = req.params.id;
    const { workflowStatus } = req.body;
    const agent = req.agent;
    
    console.log(`[AgentAPI] Agent ${agent.email} updating workflow status for conversation: ${conversationId}`);
    console.log(`[AgentAPI] Requested workflowStatus: ${workflowStatus}`);

    const allowedStatuses = ['in_progress', 'won', 'lost'];
    if (!allowedStatuses.includes(workflowStatus)) {
      return res.status(400).json({
        success: false,
        error: `Invalid workflowStatus. Must be one of: ${allowedStatuses.join(', ')}`
      });
    }

    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid conversation ID'
      });
    }

    const conversation = await Conversation.findById(conversationId)
      .populate('userId');

    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    const previousWorkflowStatus = conversation.workflowStatus;
    conversation.workflowStatus = workflowStatus;

    // 'won' or 'lost' also closes the conversation
    if (workflowStatus === 'won' || workflowStatus === 'lost') {
      console.log(`[AgentAPI] Closing conversation due to workflowStatus: ${workflowStatus}`);
      
      conversation.status = 'closed';
      conversation.unreadCount = 0;
      
      const user = conversation.userId;
      if (user) {
        user.mode = 'bot';
        user.state = 'idle';
        user.partDescription = null;
        await user.save();
        console.log(`[AgentAPI] ✅ User reset to bot mode: userId=${user._id}, phone=${user.phone}`);
      }
    }

    await conversation.save();

    console.log(`[AgentAPI] ✅ Workflow status updated: ${previousWorkflowStatus} → ${workflowStatus}`);
    if (workflowStatus === 'won' || workflowStatus === 'lost') {
      console.log(`[AgentAPI] 📊 Conversation also closed (status: ${conversation.status})`);
    }

    const populatedConversation = await getPopulatedConversation(conversationId);

    const io = req.app.get('io');
    if (io) {
      io.to('agents').emit('conversation:updated', {
        conversation: populatedConversation
      });
      console.log(`[AgentAPI] Emitted conversation:updated socket event`);
    }

    return res.status(200).json({
      success: true,
      conversation: populatedConversation
    });

  } catch (error) {
    console.error('[AgentAPI] Error updating workflow status:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to update workflow status'
    });
  }
}

export default {
  listConversations,
  getConversation,
  getMessages,
  sendReply,
  closeConversation,
  listAgents,
  assignConversation,
  updateWorkflowStatus
};
