import mongoose from 'mongoose';

/**
 * Conversation Model
 * 
 * Represents a conversation between a customer and the agent dashboard.
 * Created when a user is handed off from bot to human agent.
 * 
 * Status (technical):
 * - open: Currently active, agent can reply
 * - closed: Conversation ended, user returned to bot
 * 
 * Workflow Status (business stage):
 * - new: Handoff just happened, no agent has replied yet
 * - in_progress: Agent has replied at least once, active conversation
 * - no_answer: Agent replied but customer hasn't responded within threshold
 * - won: Conversation marked as successful outcome (auto-closes)
 * - lost: Conversation marked as unsuccessful outcome (auto-closes)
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
 * 
 * Timestamp Fields:
 * - firstAgentReplyAt: When the agent first replied (used to track response time)
 * - lastInboundAt: Last message received from customer
 * - lastOutboundAt: Last message sent by agent (used for no-answer detection)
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
  // Workflow status represents the business stage of the conversation
  workflowStatus: {
    type: String,
    enum: ['new', 'in_progress', 'no_answer', 'won', 'lost'],
    default: 'new',
    index: true
  },
  // Timestamp when the first agent reply was sent
  firstAgentReplyAt: {
    type: Date,
    default: null
  },
  // Timestamp of the last customer (inbound) message
  lastInboundAt: {
    type: Date,
    default: null
  },
  // Timestamp of the last agent (outbound) message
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
  // Phase 2: Pre-handoff automation results (n8n parts search)
  // Stores outcome of n8n search that ran before human handoff
  preHandoff: {
    type: mongoose.Schema.Types.Mixed,
    default: null
    // Shape when populated:
    // {
    //   n8n: {
    //     status: 'success_with_results' | 'success_empty' | 'failed' | 'disabled',
    //     results: [{ title, url, price?, source?, rank? }],  // 0-3 items
    //     errorCode?: string,        // Only if failed
    //     errorMessage?: string,     // Only if failed
    //     meta: { requestId?, durationMs, attempts, timestamp }
    //   }
    // }
  },
  // Phase 3: Derived automation flags for easy agent dashboard filtering
  // Redundant by design for simpler UI queries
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
      // Phase 2: Async auto-links idempotency tracking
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
    // Rules:
    // - autoResultsSent = true iff n8nStatus === 'success_with_results'
    // - failure = true iff n8nStatus === 'failed'
    // - linksSentAt = timestamp when auto-links were sent to user (prevents duplicate sends)
    // - linksJobId = BullMQ job ID that processed this conversation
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
// Indexes for workflow status queries
conversationSchema.index({ status: 1, workflowStatus: 1 });
conversationSchema.index({ workflowStatus: 1, lastMessageAt: -1 });
// Index for no-answer job queries
conversationSchema.index({ status: 1, workflowStatus: 1, lastOutboundAt: 1 });

const Conversation = mongoose.model('Conversation', conversationSchema);

export default Conversation;

