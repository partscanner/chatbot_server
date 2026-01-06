// Messages tied to Conversation (human handoff flow, separate from Session messages)
import mongoose from 'mongoose';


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
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  agentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Agent',
    default: null
  },
  source: {
    type: String,
    enum: ['agent', 'worker', 'system'],
    default: 'agent'
  },
  providerMessageId: {
    type: String,
    default: null
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  }
}, { 
  timestamps: true 
});

conversationMessageSchema.index({ conversationId: 1, createdAt: 1 });

const ConversationMessage = mongoose.model('ConversationMessage', conversationMessageSchema);

export default ConversationMessage;

