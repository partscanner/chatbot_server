import mongoose from 'mongoose';

const { Schema } = mongoose;

const PartRequestSchema = new Schema({
  user: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  session: {
    type: Schema.Types.ObjectId,
    ref: 'Session',
    required: true,
    index: true
  },
  
  vehicle: {
    plate: {
      type: String,
      required: true
    },
    make: {
      type: String,
      default: null
    },
    model: {
      type: String,
      default: null
    },
    year: {
      type: String,
      default: null
    },
    color: {
      type: String,
      default: null
    },
    isActiveData: {
      type: Boolean,
      default: true
    }
  },
  
  partDescription: {
    type: String,
    required: true
  },
  
  origin: {
    type: String,
    enum: ['whatsapp', 'admin', 'studio'],
    default: 'whatsapp'
  },
  
  status: {
    type: String,
    enum: ['pending', 'in_progress', 'completed', 'cancelled'],
    default: 'pending',
    index: true
  },
  
  internalNotes: {
    type: String,
    default: null
  },
  
  agentSummary: {
    type: String,
    default: null
  },
  
  // Support tracking fields (Phase 5)
  followUpAt: {
    type: Date,
    default: null,
    index: true
  },
  lastBotInteractionAt: {
    type: Date,
    default: null
  },
  lastUserMessageAt: {
    type: Date,
    default: null
  },
  lastSupportMessageAt: {
    type: Date,
    default: null
  },
  hasUnreadAfterBot: {
    type: Boolean,
    default: false,
    index: true
  },
  assignedTo: {
    type: String,
    default: null,
    index: true
  },
  
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Composite index for common queries
PartRequestSchema.index({ user: 1, status: 1 });
PartRequestSchema.index({ session: 1, createdAt: -1 });
PartRequestSchema.index({ followUpAt: 1, status: 1 }); // For follow-up queries
PartRequestSchema.index({ hasUnreadAfterBot: 1, status: 1 }); // For unread queries

// Keep updatedAt fresh
PartRequestSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

export const PartRequest = mongoose.model('PartRequest', PartRequestSchema);

export default PartRequest;

