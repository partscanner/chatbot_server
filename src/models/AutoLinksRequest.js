// Async auto-links job state (requestId for panel URL, idempotencyKey for deduplication)
// Active requests (queued/processing) are reusable; terminal states (links_found/no_links/error) are not
import mongoose from 'mongoose';


const autoLinksRequestSchema = new mongoose.Schema({
  requestId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  
  idempotencyKey: {
    type: String,
    required: true,
    index: true
  },
  
  jobId: {
    type: String,
    required: true,
    index: true
  },
  
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  
  userPhone: {
    type: String,
    required: true
  },
  
  plate: {
    type: String,
    required: true
  },
  
  vehicle: {
    manufacturer: { type: String, required: true },
    year: { type: String, required: true },
    model: { type: String },
    color: { type: String },
    kinui_mishari: { type: String }
  },
  
  partDescription: {
    type: String,
    required: true
  },
  
  language: {
    type: String,
    enum: ['he', 'en'],
    default: 'he'
  },
  
  status: {
    type: String,
    enum: ['queued', 'processing', 'links_found', 'no_links', 'error'],
    default: 'queued',
    required: true,
    index: true
  },
  
  results: {
    type: [{
      url: String,
      title: String,
      price: String,
      source: String
    }],
    default: []
  },
  
  errorCode: {
    type: String,
    default: null
  },
  
  errorMessage: {
    type: String,
    default: null
  },
  
  enqueuedAt: {
    type: Date,
    default: Date.now,
    required: true
  },
  
  processingStartedAt: {
    type: Date,
    default: null
  },
  
  completedAt: {
    type: Date,
    default: null
  },
  
  n8nDurationMs: {
    type: Number,
    default: null
  },
  
  sendDurationMs: {
    type: Number,
    default: null
  },
  
  attempts: {
    type: Number,
    default: 0
  },
  
  conversationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Conversation',
    default: null
  },
  
  providerMessageId: {
    type: String,
    default: null
  },
  
  webhookRequestId: {
    type: String,
    default: null
  }
}, {
  timestamps: true
});

autoLinksRequestSchema.index({ userId: 1, createdAt: -1 });
autoLinksRequestSchema.index({ status: 1, enqueuedAt: 1 });
autoLinksRequestSchema.index({ userPhone: 1, createdAt: -1 });
autoLinksRequestSchema.index({ idempotencyKey: 1, createdAt: -1 });

autoLinksRequestSchema.methods.setProcessing = function() {
  this.status = 'processing';
  this.processingStartedAt = new Date();
  this.attempts += 1;
};

autoLinksRequestSchema.methods.setLinksFound = function(results, metadata = {}) {
  this.status = 'links_found';
  this.results = results;
  this.completedAt = new Date();
  if (metadata.n8nDurationMs) this.n8nDurationMs = metadata.n8nDurationMs;
  if (metadata.sendDurationMs) this.sendDurationMs = metadata.sendDurationMs;
  if (metadata.conversationId) this.conversationId = metadata.conversationId;
  if (metadata.providerMessageId) this.providerMessageId = metadata.providerMessageId;
};

autoLinksRequestSchema.methods.setNoLinks = function(metadata = {}) {
  this.status = 'no_links';
  this.results = [];
  this.completedAt = new Date();
  if (metadata.n8nDurationMs) this.n8nDurationMs = metadata.n8nDurationMs;
  if (metadata.sendDurationMs) this.sendDurationMs = metadata.sendDurationMs;
  if (metadata.conversationId) this.conversationId = metadata.conversationId;
  if (metadata.providerMessageId) this.providerMessageId = metadata.providerMessageId;
};

autoLinksRequestSchema.methods.setError = function(errorCode, errorMessage, metadata = {}) {
  this.status = 'error';
  this.errorCode = errorCode;
  this.errorMessage = errorMessage;
  this.completedAt = new Date();
  if (metadata.n8nDurationMs) this.n8nDurationMs = metadata.n8nDurationMs;
  if (metadata.conversationId) this.conversationId = metadata.conversationId;
};

autoLinksRequestSchema.methods.isTerminal = function() {
  return ['links_found', 'no_links', 'error'].includes(this.status);
};

autoLinksRequestSchema.methods.isActive = function() {
  return ['queued', 'processing'].includes(this.status);
};

autoLinksRequestSchema.statics.findByRequestId = function(requestId) {
  return this.findOne({ requestId });
};

autoLinksRequestSchema.statics.findByUserId = function(userId, limit = 10) {
  return this.find({ userId })
    .sort({ createdAt: -1 })
    .limit(limit);
};

autoLinksRequestSchema.statics.findActiveByIdempotencyKey = function(idempotencyKey) {
  return this.findOne({
    idempotencyKey,
    status: { $in: ['queued', 'processing'] } // ONLY active states
  }).sort({ createdAt: -1 }); // Most recent first
};

autoLinksRequestSchema.statics.findByIdempotencyKey = function(idempotencyKey) {
  return this.findOne({ idempotencyKey })
    .sort({ createdAt: -1 }); // Most recent first
};

const AutoLinksRequest = mongoose.model('AutoLinksRequest', autoLinksRequestSchema);

export default AutoLinksRequest;

