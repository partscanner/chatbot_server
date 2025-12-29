import mongoose from 'mongoose';

/**
 * AutoLinksRequest Model
 * 
 * Persistent request record for async auto-links processing.
 * Created at enqueue time, updated by worker with final status.
 * Provides stable state for panel UI before worker completes.
 * 
 * Status Flow:
 *   queued → processing → links_found | no_links | error
 * 
 * Panel URL: /panel/requests/:requestId
 * 
 * Idempotency Strategy:
 *   - requestId: random, unguessable, used in panel URL
 *   - idempotencyKey: deterministic (userId + normalized partDescription)
 *   - jobId: BullMQ job ID (same as idempotencyKey for queue deduplication)
 */

const autoLinksRequestSchema = new mongoose.Schema({
  // Public request identifier (random, unguessable)
  requestId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  
  // Idempotency key (deterministic: userId + normalized partDescription)
  idempotencyKey: {
    type: String,
    required: true,
    index: true
  },
  
  // BullMQ job ID (same as idempotencyKey for correlation)
  jobId: {
    type: String,
    required: true,
    index: true
  },
  
  // User context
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
  
  // Vehicle context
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
  
  // Request details
  partDescription: {
    type: String,
    required: true
  },
  
  language: {
    type: String,
    enum: ['he', 'en'],
    default: 'he'
  },
  
  // Status tracking
  status: {
    type: String,
    enum: ['queued', 'processing', 'links_found', 'no_links', 'error'],
    default: 'queued',
    required: true,
    index: true
  },
  
  // Results (populated by worker on success)
  results: {
    type: [{
      url: String,
      title: String,
      price: String,
      source: String
    }],
    default: []
  },
  
  // Error tracking (populated by worker on error)
  errorCode: {
    type: String,
    default: null
  },
  
  errorMessage: {
    type: String,
    default: null
  },
  
  // Timing metadata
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
  
  // Processing metadata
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
  
  // Related records (populated by worker)
  conversationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Conversation',
    default: null
  },
  
  providerMessageId: {
    type: String,
    default: null
  },
  
  // Correlation
  webhookRequestId: {
    type: String,
    default: null
  }
}, {
  timestamps: true
});

// Indexes for efficient queries
autoLinksRequestSchema.index({ userId: 1, createdAt: -1 });
autoLinksRequestSchema.index({ status: 1, enqueuedAt: 1 });
autoLinksRequestSchema.index({ userPhone: 1, createdAt: -1 });
autoLinksRequestSchema.index({ idempotencyKey: 1, createdAt: -1 });

// Methods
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

/**
 * Check if this request is in a terminal state
 * @returns {boolean}
 */
autoLinksRequestSchema.methods.isTerminal = function() {
  return ['links_found', 'no_links', 'error'].includes(this.status);
};

/**
 * Check if this request is still active/in-flight
 * @returns {boolean}
 */
autoLinksRequestSchema.methods.isActive = function() {
  return ['queued', 'processing'].includes(this.status);
};

// Static methods
autoLinksRequestSchema.statics.findByRequestId = function(requestId) {
  return this.findOne({ requestId });
};

autoLinksRequestSchema.statics.findByUserId = function(userId, limit = 10) {
  return this.find({ userId })
    .sort({ createdAt: -1 })
    .limit(limit);
};

/**
 * Find an active (reusable) request by idempotency key
 * 
 * Phase 1b Idempotency Rule (AUTHORITATIVE):
 * - Reuse ONLY if status is 'queued' or 'processing' (active, non-terminal)
 * - Terminal states ('links_found', 'no_links', 'error') are NEVER reused
 * - This prevents serving stale results and ensures each new user intent gets fresh processing
 * 
 * Rationale:
 * - User may retry while job is in-flight → reuse same request (avoid duplicate jobs)
 * - User submits same query after completion → should get NEW search (context may have changed)
 * - Terminal results should not be "cached" via idempotency mechanism
 * 
 * @param {string} idempotencyKey - Deterministic key (userId + normalized partDescription)
 * @returns {Promise<AutoLinksRequest|null>}
 */
autoLinksRequestSchema.statics.findActiveByIdempotencyKey = function(idempotencyKey) {
  return this.findOne({
    idempotencyKey,
    status: { $in: ['queued', 'processing'] } // ONLY active states
  }).sort({ createdAt: -1 }); // Most recent first
};

/**
 * Find most recent request by idempotency key (any status)
 * 
 * Used when BullMQ reports duplicate job ID to resolve the existing request.
 * Does NOT filter by status (needed for error recovery scenarios).
 * 
 * @param {string} idempotencyKey - Deterministic key (userId + normalized partDescription)
 * @returns {Promise<AutoLinksRequest|null>}
 */
autoLinksRequestSchema.statics.findByIdempotencyKey = function(idempotencyKey) {
  return this.findOne({ idempotencyKey })
    .sort({ createdAt: -1 }); // Most recent first
};

const AutoLinksRequest = mongoose.model('AutoLinksRequest', autoLinksRequestSchema);

export default AutoLinksRequest;

