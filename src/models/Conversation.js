import mongoose from 'mongoose';

/**
 * Conversation Model
 * 
 * Represents a conversation between a customer and the agent dashboard.
 * Created when a user is handed off from bot to human agent.
 * 
 * Status:
 * - open: Currently active, agent can reply
 * - closed: Conversation ended, user returned to bot
 * 
 * Unread Count Logic:
 * - Increments when customer sends inbound message
 * - Resets to 0 when agent sends outbound reply
 * - Represents "messages from customer since last agent reply"
 * 
 * Last Message Direction:
 * - 'inbound': Last message was from customer
 * - 'outbound': Last message was from agent
 * - Used by frontend to determine if unread badge should show
 */

const conversationSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  userPhone: {
    type: String,
    required: true,
    index: true
  },
  status: {
    type: String,
    enum: ['open', 'closed'],
    default: 'open',
    index: true
  },
  lastMessageAt: {
    type: Date,
    default: Date.now,
    index: true
  },
  lastMessagePreview: {
    type: String,
    default: ''
  },
  // Direction of the last message ('inbound' from customer or 'outbound' from agent)
  // Used with unreadCount to determine if unread badge should show in frontend
  lastMessageDirection: {
    type: String,
    enum: ['inbound', 'outbound'],
    default: null
  },
  // Unread count for agent (increments when customer sends message, resets when agent replies)
  // Represents "number of customer messages since last agent reply"
  unreadCount: {
    type: Number,
    default: 0
  },
  // Vehicle and part context
  plate: {
    type: String,
    default: null
  },
  vehicle: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  partDescription: {
    type: String,
    default: null
  },
  // Agent assignment - which agent is responsible for this conversation
  // null means unassigned (any agent can pick it up)
  assignedAgent: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Agent',
    default: null,
    index: true
  }
}, { 
  timestamps: true 
});

// Compound index for efficient queries
conversationSchema.index({ status: 1, lastMessageAt: -1 });
conversationSchema.index({ userId: 1, status: 1 });
conversationSchema.index({ assignedAgent: 1, status: 1 });
conversationSchema.index({ assignedAgent: 1, lastMessageAt: -1 });

const Conversation = mongoose.model('Conversation', conversationSchema);

export default Conversation;

