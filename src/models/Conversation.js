// Human handoff conversation (workflowStatus tracks business stage, unreadCount resets on agent reply)
import mongoose from 'mongoose';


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
  workflowStatus: {
    type: String,
    enum: ['new', 'in_progress', 'no_answer', 'won', 'lost'],
    default: 'new',
    index: true
  },
  firstAgentReplyAt: {
    type: Date,
    default: null
  },
  lastInboundAt: {
    type: Date,
    default: null
  },
  lastOutboundAt: {
    type: Date,
    default: null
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
  lastMessageDirection: {
    type: String,
    enum: ['inbound', 'outbound'],
    default: null
  },
  unreadCount: {
    type: Number,
    default: 0
  },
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
  preHandoff: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  automation: {
    type: {
      n8nStatus: {
        type: String,
        enum: ['success_with_results', 'success_empty', 'failed', 'disabled', null],
        default: null
      },
      autoResultsSent: {
        type: Boolean,
        default: false
      },
      failure: {
        type: Boolean,
        default: false
      },
      linksSentAt: {
        type: Date,
        default: null
      },
      linksJobId: {
        type: String,
        default: null
      }
    },
    default: null
  },
  assignedAgent: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Agent',
    default: null,
    index: true
  }
}, { 
  timestamps: true 
});

conversationSchema.index({ status: 1, lastMessageAt: -1 });
conversationSchema.index({ userId: 1, status: 1 });
conversationSchema.index({ assignedAgent: 1, status: 1 });
conversationSchema.index({ assignedAgent: 1, lastMessageAt: -1 });
conversationSchema.index({ status: 1, workflowStatus: 1 });
conversationSchema.index({ workflowStatus: 1, lastMessageAt: -1 });
conversationSchema.index({ status: 1, workflowStatus: 1, lastOutboundAt: 1 });

const Conversation = mongoose.model('Conversation', conversationSchema);

export default Conversation;

