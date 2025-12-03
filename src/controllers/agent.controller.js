/**
 * Agent Controller
 * 
 * Handles agent-facing API endpoints for managing conversations.
 */

import mongoose from 'mongoose';
import Conversation from '../models/Conversation.js';
import ConversationMessage from '../models/ConversationMessage.js';
import User from '../models/User.js';
import Agent from '../models/Agent.js';
import { sendAgentReply } from '../services/agent.messaging.service.js';

/**
 * Helper function to get a conversation with all necessary populations
 * Used to ensure consistent response shape across all endpoints
 * Also normalizes workflowStatus for legacy conversations
 * 
 * @param {string|ObjectId} conversationId 
 * @returns {Promise<Object>} Populated conversation object with workflowStatus guaranteed
 */
async function getPopulatedConversation(conversationId) {
  const conversation = await Conversation.findById(conversationId)
    .populate('userId', 'phone language')
    .populate('assignedAgent', '_id name email role')
    .lean();
  
  // Defensive: Normalize workflowStatus for legacy conversations
  if (conversation && (conversation.workflowStatus === null || conversation.workflowStatus === undefined)) {
    console.warn(`[AgentAPI] ⚠️  Conversation ${conversation._id} has undefined workflowStatus, defaulting to 'new'`);
    conversation.workflowStatus = 'new';
  }
  
  return conversation;
}

/**
 * List conversations
 * GET /agent/conversations?status=open&page=1&pageSize=20&agentId=<id>&mine=true&workflowStatus=new
 * 
 * Query Parameters:
 * @param {string} [status='open'] - Filter by status: 'open' or 'closed'
 * @param {string} [workflowStatus] - Filter by workflow status: 'new' | 'in_progress' | 'no_answer' | 'won' | 'lost'
 * @param {number} [page=1] - Page number for pagination (1-indexed)
 * @param {number} [pageSize=20] - Items per page (max: 100)
 * @param {string} [agentId] - Filter by assigned agent ObjectId
 * @param {string} [mine] - If 'true', filter by current authenticated agent
 * 
 * Workflow Status Filter Logic:
 * - If workflowStatus is 'new', 'in_progress', or 'no_answer': forces status='open'
 * - If workflowStatus is 'won' or 'lost': ignores status param, filters only by workflowStatus
 * - If workflowStatus is not provided: uses status param as before
 * 
 * Response Schema (HTTP 200):
 * @returns {Object} Paginated conversation list
 * @returns {boolean} success - Always true on success
 * @returns {Array<Conversation>} items - Array of conversation objects (NOTE: key is "items", not "conversations")
 * @returns {number} page - Current page number
 * @returns {number} pageSize - Items per page
 * @returns {number} total - Total number of conversations matching the filter
 * 
 * Conversation Object Structure:
 * @typedef {Object} Conversation
 * @property {string} _id - MongoDB ObjectId
 * @property {string} userId - User ObjectId (populated with phone, language)
 * @property {string} userPhone - Customer's phone number (e.g., "972557700847")
 * @property {string} status - 'open' or 'closed'
 * @property {string} workflowStatus - 'new' | 'in_progress' | 'no_answer' | 'won' | 'lost'
 * @property {string} lastMessageAt - ISO date string of last message
 * @property {string} lastMessagePreview - Preview text of last message (max 100 chars)
 * @property {number} unreadCount - Number of unread messages from customer
 * @property {string|null} plate - License plate number (if available)
 * @property {Object|null} vehicle - Vehicle details object (make, model, year, color)
 * @property {string|null} partDescription - Part description from customer
 * @property {Object|null} assignedAgent - Assigned agent (populated with _id, name, email, role)
 * @property {string} createdAt - ISO date string when conversation was created
 * @property {string} updatedAt - ISO date string when conversation was last updated
 * 
 * Example Response:
 * {
 *   "success": true,
 *   "items": [
 *     {
 *       "_id": "6742a1b3c4d5e6f7g8h9i0j1",
 *       "userId": { "_id": "123...", "phone": "972557700847", "language": "he" },
 *       "userPhone": "972557700847",
 *       "status": "open",
 *       "workflowStatus": "in_progress",
 *       "lastMessageAt": "2024-11-25T10:30:00.000Z",
 *       "lastMessagePreview": "I need a front bumper for my Toyota",
 *       "unreadCount": 2,
 *       "plate": "1234567",
 *       "vehicle": { "make": "טויוטה", "model": "קורולה", "year": 2018, "color": "לבן" },
 *       "partDescription": "front bumper",
 *       "assignedAgent": { "_id": "abc...", "name": "John", "email": "john@example.com", "role": "agent" },
 *       "createdAt": "2024-11-25T10:15:00.000Z",
 *       "updatedAt": "2024-11-25T10:30:00.000Z"
 *     }
 *   ],
 *   "page": 1,
 *   "pageSize": 20,
 *   "total": 42
 * }
 * 
 * Error Response (HTTP 400):
 * {
 *   "success": false,
 *   "error": "Invalid status. Must be \"open\" or \"closed\""
 * }
 * 
 * Error Response (HTTP 500):
 * {
 *   "success": false,
 *   "error": "Failed to list conversations"
 * }
 * 
 * IMPORTANT: The conversations array is returned under the key "items", NOT "conversations".
 * This is the stable API contract that the frontend depends on.
 */
export async function listConversations(req, res) {
  try {
    const status = req.query.status || 'open';
    const { workflowStatus } = req.query;
    const page = parseInt(req.query.page || '1', 10);
    const pageSize = Math.min(parseInt(req.query.pageSize || '20', 10), 100);
    const { agentId, mine } = req.query;
    
    console.log(`[AgentAPI] Listing conversations - status: ${status}, workflowStatus: ${workflowStatus || 'any'}, page: ${page}, pageSize: ${pageSize}, agentId: ${agentId || 'none'}, mine: ${mine || 'false'}`);

    // Validate workflowStatus if provided
    const validWorkflowStatuses = ['new', 'in_progress', 'no_answer', 'won', 'lost'];
    if (workflowStatus && !validWorkflowStatuses.includes(workflowStatus)) {
      return res.status(400).json({
        success: false,
        error: `Invalid workflowStatus. Must be one of: ${validWorkflowStatuses.join(', ')}`
      });
    }

    // Build query based on workflowStatus
    const query = {};
    
    if (workflowStatus) {
      // workflowStatus filter takes precedence
      if (['new', 'in_progress', 'no_answer'].includes(workflowStatus)) {
        // These are open conversation workflow statuses
        query.status = 'open';
        query.workflowStatus = workflowStatus;
        console.log(`[AgentAPI] Filtering by workflowStatus=${workflowStatus} (forced status=open)`);
      } else if (['won', 'lost'].includes(workflowStatus)) {
        // For won/lost, ignore status and filter only by workflowStatus
        // These conversations are typically closed but we want to show them regardless
        query.workflowStatus = workflowStatus;
        console.log(`[AgentAPI] Filtering by workflowStatus=${workflowStatus} (ignoring status param)`);
      }
    } else {
      // No workflowStatus filter - use traditional status filtering
      // Validate status
      if (!['open', 'closed'].includes(status)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid status. Must be "open" or "closed"'
        });
      }
      query.status = status;
    }
    
    // Filter by assigned agent
    if (agentId) {
      // Validate agentId is a valid ObjectId
      if (!mongoose.Types.ObjectId.isValid(agentId)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid agentId. Must be a valid ObjectId'
        });
      }
      query.assignedAgent = agentId;
      console.log(`[AgentAPI] Filtering by agentId: ${agentId}`);
    } else if (mine === 'true') {
      // Filter by current authenticated agent
      query.assignedAgent = req.agent._id;
      console.log(`[AgentAPI] Filtering by mine (agent: ${req.agent._id})`);
    }
    
    // Calculate pagination
    const skip = (page - 1) * pageSize;
    
    // Fetch conversations with assignedAgent populated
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

    // Defensive: Normalize fields for legacy conversations that may be missing new fields
    for (const conversation of items) {
      // Fill in workflowStatus if undefined (for old conversations created before this field)
      if (conversation.workflowStatus === null || conversation.workflowStatus === undefined) {
        console.warn(`[AgentAPI] ⚠️  Conversation ${conversation._id} has undefined workflowStatus, defaulting to 'new'`);
        conversation.workflowStatus = 'new';
      }
      
      // Fill in lastMessageDirection if undefined (for old conversations)
      if (conversation.lastMessageDirection === null || conversation.lastMessageDirection === undefined) {
        console.warn(`[AgentAPI] ⚠️  Conversation ${conversation._id} has undefined lastMessageDirection, deriving from messages`);
        
        // Try to get the last message for this conversation
        const lastMessage = await ConversationMessage.findOne({
          conversationId: conversation._id
        }).sort({ createdAt: -1 }).lean();
        
        if (lastMessage) {
          conversation.lastMessageDirection = lastMessage.direction;
          console.log(`[AgentAPI] 📊 Derived lastMessageDirection='${lastMessage.direction}' from last message`);
        } else {
          // Default to 'inbound' if no messages found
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

/**
 * Get conversation details
 * GET /agent/conversations/:id
 */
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

    // Defensive: Normalize workflowStatus for legacy conversations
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

/**
 * Get messages for a conversation
 * GET /agent/conversations/:id/messages?before=<ISODate>&limit=50
 * 
 * Query params:
 * - before: ISO date for pagination (returns messages before this date)
 * - limit: max messages to return (default: 50, max: 100)
 */
export async function getMessages(req, res) {
  try {
    const conversationId = req.params.id;
    const before = req.query.before;
    const limit = Math.min(parseInt(req.query.limit || '50', 10), 100);
    
    console.log(`[AgentAPI] Getting messages for conversation: ${conversationId}`);

    // Verify conversation exists
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    // Build query
    const query = { conversationId };
    
    if (before) {
      query.createdAt = { $lt: new Date(before) };
    }

    // Fetch messages (ordered ascending by createdAt)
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

/**
 * Send reply from agent
 * POST /agent/conversations/:id/reply
 * 
 * Body: { text: string }
 */
export async function sendReply(req, res) {
  try {
    const conversationId = req.params.id;
    const { text } = req.body;
    const agent = req.agent; // Attached by requireAgentAuth middleware
    
    console.log(`[AgentAPI] Agent ${agent.email} sending reply to conversation: ${conversationId}`);

    // Validate text
    if (!text || !text.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Message text is required'
      });
    }

    // Find conversation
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

    // Send WhatsApp message to customer
    const sendResult = await sendAgentReply(conversation.userPhone, text);

    if (!sendResult.success) {
      console.error('[AgentAPI] Failed to send WhatsApp message:', sendResult.error);
      return res.status(500).json({
        success: false,
        error: 'Failed to send WhatsApp message'
      });
    }

    // Create message record
    const message = await ConversationMessage.create({
      conversationId: conversation._id,
      direction: 'outbound',
      text: text.trim(),
      userId: conversation.userId,
      agentId: agent._id
    });

    const now = new Date();

    // Update conversation after agent reply
    conversation.lastMessageAt = now;
    conversation.lastOutboundAt = now; // Track when agent last replied
    conversation.lastMessagePreview = text.trim().substring(0, 100);
    conversation.lastMessageDirection = 'outbound'; // Last message is from agent
    conversation.unreadCount = 0; // Reset unread - agent has responded to all messages
    
    // If this is the first agent reply, transition from 'new' to 'in_progress'
    if (conversation.workflowStatus === 'new') {
      conversation.workflowStatus = 'in_progress';
      conversation.firstAgentReplyAt = now;
      console.log(`[AgentAPI] 📊 First agent reply - workflowStatus: 'new' → 'in_progress'`);
    }
    
    await conversation.save();

    console.log(`[AgentAPI] ✅ Reply sent successfully`);
    console.log(`[AgentAPI] 📊 Updated conversation: lastMessageDirection='outbound', unreadCount=0, workflowStatus=${conversation.workflowStatus}`);

    // Emit Socket.IO events (will be handled by socket service)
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

/**
 * Close conversation
 * PATCH /agent/conversations/:id/close
 * 
 * Closes the conversation and returns user to bot mode
 */
export async function closeConversation(req, res) {
  try {
    const conversationId = req.params.id;
    const agent = req.agent;
    
    console.log(`[AgentAPI] Agent ${agent.email} closing conversation: ${conversationId}`);

    // Find conversation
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

    // Close conversation
    conversation.status = 'closed';
    conversation.unreadCount = 0;
    await conversation.save();

    console.log(`[AgentAPI] Conversation closed: conversationId=${conversation._id}, userId=${conversation.userId._id}`);

    // Update user: return to bot mode and reset state
    // This ensures the next incoming message goes through the bot flow
    const user = conversation.userId;
    user.mode = 'bot';
    user.state = 'idle';
    
    // Clear context fields so user gets a fresh start
    // Note: We preserve lastPlate and lastVehicle since the bot can reuse them
    // if the same customer returns, but we clear partDescription since that
    // was specific to this conversation
    user.partDescription = null;
    
    await user.save();

    console.log(`[AgentAPI] ✅ User reset to bot mode: userId=${user._id}, phone=${user.phone}`);

    // Emit Socket.IO event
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

/**
 * List all active agents
 * GET /agent/agents
 * 
 * Returns all agents where isActive: true
 * Used by frontend to populate agent assignment dropdown
 * 
 * Response:
 * {
 *   "success": true,
 *   "items": [
 *     { "id": "...", "name": "John Doe", "email": "john@example.com", "role": "agent", "isActive": true }
 *   ]
 * }
 */
export async function listAgents(req, res) {
  try {
    console.log('[AgentAPI] Listing active agents');

    const agents = await Agent.find({ isActive: true })
      .select('_id name email role isActive')
      .sort({ name: 1 })
      .lean();

    // Map _id to id for consistent frontend response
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

/**
 * Assign or unassign a conversation to an agent
 * PATCH /agent/conversations/:id/assign
 * 
 * Body: { assignedAgentId: ObjectId | null }
 * 
 * - If assignedAgentId is a valid Agent _id, assigns the conversation to that agent
 * - If assignedAgentId is null or missing, clears the assignment (unassigns)
 * 
 * Response:
 * {
 *   "success": true,
 *   "conversation": { ... populated conversation object ... }
 * }
 */
export async function assignConversation(req, res) {
  try {
    const conversationId = req.params.id;
    // Accept both 'assignedAgentId' (frontend standard) and 'agentId' (backward compat)
    const assignedAgentId = req.body.assignedAgentId !== undefined 
      ? req.body.assignedAgentId 
      : req.body.agentId;
    const currentAgent = req.agent;
    
    console.log(`[AgentAPI] Agent ${currentAgent.email} assigning conversation ${conversationId}`);
    console.log(`[AgentAPI] Request body:`, JSON.stringify(req.body));
    console.log(`[AgentAPI] Resolved assignedAgentId: ${assignedAgentId === null ? 'null' : (assignedAgentId || 'undefined')}`);

    // Validate conversationId
    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid conversation ID'
      });
    }

    // Find conversation
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    console.log(`[AgentAPI] Current assignedAgent: ${conversation.assignedAgent || 'null'}`);

    // Handle assignment
    if (assignedAgentId === null || assignedAgentId === undefined || assignedAgentId === '') {
      // Unassign the conversation
      conversation.assignedAgent = null;
      console.log(`[AgentAPI] Unassigning conversation ${conversationId}`);
    } else {
      // Validate assignedAgentId is a valid ObjectId
      if (!mongoose.Types.ObjectId.isValid(assignedAgentId)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid assignedAgentId. Must be a valid ObjectId or null'
        });
      }

      // Verify the agent exists and is active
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

      // Assign the conversation
      conversation.assignedAgent = assignedAgentId;
      console.log(`[AgentAPI] Assigning conversation ${conversationId} to agent ${targetAgent.email}`);
    }

    // Always save, even if the value didn't change
    await conversation.save();
    console.log(`[AgentAPI] Conversation saved. New assignedAgent: ${conversation.assignedAgent || 'null'}`);

    // Get populated conversation for response
    const populatedConversation = await getPopulatedConversation(conversationId);

    // Emit Socket.IO event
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

/**
 * Update conversation workflow status
 * PATCH /agent/conversations/:id/workflow-status
 * 
 * Body: { workflowStatus: 'in_progress' | 'won' | 'lost' }
 * 
 * - 'in_progress': Only changes workflowStatus (e.g., from 'no_answer' back to active)
 * - 'won' or 'lost': Also closes the conversation and resets user to bot mode
 * 
 * Response:
 * {
 *   "success": true,
 *   "conversation": { ... populated conversation object ... }
 * }
 */
export async function updateWorkflowStatus(req, res) {
  try {
    const conversationId = req.params.id;
    const { workflowStatus } = req.body;
    const agent = req.agent;
    
    console.log(`[AgentAPI] Agent ${agent.email} updating workflow status for conversation: ${conversationId}`);
    console.log(`[AgentAPI] Requested workflowStatus: ${workflowStatus}`);

    // Validate workflowStatus value
    const allowedStatuses = ['in_progress', 'won', 'lost'];
    if (!allowedStatuses.includes(workflowStatus)) {
      return res.status(400).json({
        success: false,
        error: `Invalid workflowStatus. Must be one of: ${allowedStatuses.join(', ')}`
      });
    }

    // Validate conversationId
    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid conversation ID'
      });
    }

    // Find conversation with user populated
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

    // If 'won' or 'lost', also close the conversation
    if (workflowStatus === 'won' || workflowStatus === 'lost') {
      console.log(`[AgentAPI] Closing conversation due to workflowStatus: ${workflowStatus}`);
      
      conversation.status = 'closed';
      conversation.unreadCount = 0;
      
      // Reset user to bot mode (same as closeConversation)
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

    // Get populated conversation for response
    const populatedConversation = await getPopulatedConversation(conversationId);

    // Emit Socket.IO event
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

