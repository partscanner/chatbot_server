import mongoose from 'mongoose';

/**
 * ConversationMessage Model
 * 
 * Represents a message within a Conversation (human handoff flow).
 * Different from the existing Message model which is tied to Session.
 * 
 * Direction:
 * - inbound: From customer to agent
 * - outbound: From agent to customer
 */

const conversationMessageSchema = new mongoose.Schema({
  conversationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Conversation',
    required: true,
    index: true
  },
  direction: {
    type: String,
    enum: ['inbound', 'outbound'],
    required: true,
    index: true
  },
  text: {
    type: String,
    required: true
  },
  // Reference to User (customer) - always populated for inbound messages
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  // Reference to Agent - populated for outbound messages
  agentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Agent',
    default: null
  }
}, { 
  timestamps: true 
});

// Compound index for efficient message retrieval
conversationMessageSchema.index({ conversationId: 1, createdAt: 1 });

const ConversationMessage = mongoose.model('ConversationMessage', conversationMessageSchema);

export default ConversationMessage;

