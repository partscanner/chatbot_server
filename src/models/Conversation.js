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
  // Unread count for agent (increments when customer sends message)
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
  }
}, { 
  timestamps: true 
});

// Compound index for efficient queries
conversationSchema.index({ status: 1, lastMessageAt: -1 });
conversationSchema.index({ userId: 1, status: 1 });

const Conversation = mongoose.model('Conversation', conversationSchema);

export default Conversation;

