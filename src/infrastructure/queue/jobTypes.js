/**
 * Auto-Links Job Type Definitions
 * 
 * Phase 1: BullMQ job contracts for async auto-links delivery
 * 
 * This module defines the job types, payload contracts, and idempotency strategy
 * for the auto-links queue system.
 * 
 * Design principles:
 * - Explicit payload contracts with JSDoc types
 * - Idempotency via deterministic job IDs
 * - Clear validation with fail-fast errors
 * - No business logic (pure data structures)
 */

/**
 * @typedef {Object} AutoLinksJobPayload
 * @property {string} requestId - Unique request ID for correlation and panel URL
 * @property {string} userId - MongoDB ObjectId of the user (hex string)
 * @property {string} userPhone - User's phone number (normalized, e.g., "972501234567")
 * @property {string} plate - Vehicle license plate number
 * @property {string} partDescription - User's part description text
 * @property {Object} vehicle - Vehicle information object
 * @property {string} vehicle.manufacturer - Vehicle manufacturer/make
 * @property {string} vehicle.year - Vehicle year
 * @property {string} [vehicle.model] - Vehicle model (optional)
 * @property {string} [vehicle.color] - Vehicle color (optional)
 * @property {string} [vehicle.kinui_mishari] - Commercial description (optional)
 * @property {string} [language] - User language ('he' or 'en')
 * @property {number} timestamp - Job creation timestamp (milliseconds since epoch)
 * @property {string} [webhookRequestId] - Original webhook request ID for correlation (optional)
 * @property {string} [retryReason] - Reason for retry if this is a retry attempt (optional)
 */

/**
 * Job type constants
 */
export const JOB_TYPES = {
  AUTO_LINKS_SEND: 'auto-links-send',
};

/**
 * Queue name
 */
export const QUEUE_NAME = 'auto-links';

/**
 * Job options defaults
 * 
 * Phase 1c-1: Final retention policy - immediate removal for both completed and failed jobs
 * 
 * Rationale:
 * - Deterministic jobIds must NEVER block future requests after terminal state
 * - Failed jobs were blocking re-enqueue after error (user couldn't retry)
 * - AutoLinksRequest is source of truth for all states (success, failure, error)
 * - Observability: Use AutoLinksRequest.find({status: 'error'}) for failed job analysis
 * 
 * Trade-offs accepted:
 * - Cannot inspect failed jobs in BullMQ UI after removal
 * - Mitigation: All failure data stored in AutoLinksRequest (errorCode, errorMessage, timestamps)
 */
export const JOB_OPTIONS = {
  // Maximum retry attempts
  attempts: 3,
  
  // Exponential backoff: 10s, 30s, 90s
  backoff: {
    type: 'exponential',
    delay: 10000, // 10 seconds base delay
  },
  
  // Cleanup policy - PHASE 1C-1: Immediate removal for both success and failure
  removeOnComplete: true,  // Remove immediately on completion
  removeOnFail: true,      // Remove immediately on failure (PHASE 1C-1: was 1 hour)
};

/**
 * Generate deterministic idempotency key
 * 
 * Used for:
 * - Detecting duplicate requests from the same user for the same part
 * - Reusing existing AutoLinksRequest records when appropriate
 * - BullMQ job ID (to prevent duplicate queue jobs)
 * 
 * NOT used for:
 * - Panel URLs (use requestId instead - random, unguessable)
 * 
 * @param {string} userId - User MongoDB ObjectId
 * @param {string} partDescription - Part description text
 * @returns {string} Deterministic idempotency key
 */
export function generateIdempotencyKey(userId, partDescription) {
  // Normalize part description: lowercase, trim, remove extra whitespace
  const normalized = partDescription
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
  
  // Create a simple hash from the normalized description
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    const char = normalized.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  
  // Format: autolinks:{userId-suffix}:{hash}
  const userIdSuffix = userId.slice(-8);
  return `autolinks:${userIdSuffix}:${Math.abs(hash)}`;
}

/**
 * Generate deterministic job ID for BullMQ idempotency
 * 
 * Strategy: Same as idempotencyKey to ensure queue-level deduplication
 * Rationale:
 * - Same user asking for same part should not create duplicate jobs
 * - If user submits twice in quick succession, BullMQ will reject duplicate
 * - Different part descriptions create different jobs (intentional)
 * 
 * @param {string} userId - User MongoDB ObjectId
 * @param {string} partDescription - Part description text
 * @returns {string} Deterministic job ID (same format as idempotencyKey)
 */
export function generateJobId(userId, partDescription) {
  return generateIdempotencyKey(userId, partDescription);
}

/**
 * Validate auto-links job payload
 * 
 * @param {any} payload - Payload to validate
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateJobPayload(payload) {
  const errors = [];
  
  if (!payload || typeof payload !== 'object') {
    return { valid: false, errors: ['Payload must be an object'] };
  }
  
  // Required fields
  if (!payload.requestId || typeof payload.requestId !== 'string') {
    errors.push('requestId is required and must be a string');
  }
  
  if (!payload.userId || typeof payload.userId !== 'string') {
    errors.push('userId is required and must be a string');
  }
  
  if (!payload.userPhone || typeof payload.userPhone !== 'string') {
    errors.push('userPhone is required and must be a string');
  }
  
  if (!payload.plate || typeof payload.plate !== 'string') {
    errors.push('plate is required and must be a string');
  }
  
  if (!payload.partDescription || typeof payload.partDescription !== 'string') {
    errors.push('partDescription is required and must be a string');
  }
  
  if (!payload.vehicle || typeof payload.vehicle !== 'object') {
    errors.push('vehicle is required and must be an object');
  } else {
    if (!payload.vehicle.manufacturer || typeof payload.vehicle.manufacturer !== 'string') {
      errors.push('vehicle.manufacturer is required and must be a string');
    }
    
    if (!payload.vehicle.year || typeof payload.vehicle.year !== 'string') {
      errors.push('vehicle.year is required and must be a string');
    }
  }
  
  if (payload.language && !['he', 'en'].includes(payload.language)) {
    errors.push('language must be "he" or "en" if provided');
  }
  
  if (!payload.timestamp || typeof payload.timestamp !== 'number') {
    errors.push('timestamp is required and must be a number');
  }
  
  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Create a validated job payload
 * 
 * @param {Object} params
 * @param {string} params.requestId
 * @param {string} params.userId
 * @param {string} params.userPhone
 * @param {string} params.plate
 * @param {string} params.partDescription
 * @param {Object} params.vehicle
 * @param {string} [params.language]
 * @param {string} [params.webhookRequestId]
 * @param {string} [params.retryReason]
 * @returns {AutoLinksJobPayload}
 * @throws {Error} If validation fails
 */
export function createJobPayload(params) {
  const payload = {
    requestId: params.requestId,
    userId: params.userId,
    userPhone: params.userPhone,
    plate: params.plate,
    partDescription: params.partDescription,
    vehicle: params.vehicle,
    language: params.language || 'he',
    timestamp: Date.now(),
    webhookRequestId: params.webhookRequestId || undefined,
    retryReason: params.retryReason || undefined,
  };
  
  const validation = validateJobPayload(payload);
  
  if (!validation.valid) {
    throw new Error(
      `Invalid auto-links job payload:\n  ${validation.errors.join('\n  ')}`
    );
  }
  
  return payload;
}

