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
 * @property {string} userId - MongoDB ObjectId of the user (hex string)
 * @property {string} userPhone - User's phone number (normalized, e.g., "972501234567")
 * @property {string} conversationId - MongoDB ObjectId of the conversation (hex string)
 * @property {string} plate - Vehicle license plate number
 * @property {string} partDescription - User's part description text
 * @property {Object} vehicle - Vehicle information object
 * @property {string} vehicle.manufacturer - Vehicle manufacturer/make
 * @property {string} vehicle.year - Vehicle year
 * @property {string} [vehicle.model] - Vehicle model (optional)
 * @property {string} [vehicle.color] - Vehicle color (optional)
 * @property {string} [vehicle.kinui_mishari] - Commercial description (optional)
 * @property {number} timestamp - Job creation timestamp (milliseconds since epoch)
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
 */
export const JOB_OPTIONS = {
  // Maximum retry attempts
  attempts: 3,
  
  // Exponential backoff: 10s, 30s, 90s
  backoff: {
    type: 'exponential',
    delay: 10000, // 10 seconds base delay
  },
  
  // Cleanup policy
  removeOnComplete: {
    count: 100, // Keep last 100 completed jobs for debugging
    age: 24 * 60 * 60, // Remove completed jobs older than 24 hours (seconds)
  },
  
  removeOnFail: {
    count: 500, // Keep last 500 failed jobs for analysis
    age: 7 * 24 * 60 * 60, // Remove failed jobs older than 7 days (seconds)
  },
};

/**
 * Generate deterministic job ID for idempotency
 * 
 * Strategy: conversationId + partDescription hash
 * Rationale:
 * - Same user asking for same part for same vehicle should not create duplicate jobs
 * - If user submits twice in quick succession, only one job is processed
 * - Different part descriptions create different jobs (intentional)
 * 
 * @param {string} conversationId - Conversation MongoDB ObjectId
 * @param {string} partDescription - Part description text
 * @returns {string} Deterministic job ID
 */
export function generateJobId(conversationId, partDescription) {
  // Normalize part description: lowercase, trim, remove extra whitespace
  const normalized = partDescription
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
  
  // Create a simple hash from the normalized description
  // (BullMQ will use the full jobId, so no collision risk)
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    const char = normalized.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  
  // Format: autolinks:{conversationId}:{hash}
  return `autolinks:${conversationId}:${Math.abs(hash)}`;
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
  if (!payload.userId || typeof payload.userId !== 'string') {
    errors.push('userId is required and must be a string');
  }
  
  if (!payload.userPhone || typeof payload.userPhone !== 'string') {
    errors.push('userPhone is required and must be a string');
  }
  
  if (!payload.conversationId || typeof payload.conversationId !== 'string') {
    errors.push('conversationId is required and must be a string');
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
 * @param {string} params.userId
 * @param {string} params.userPhone
 * @param {string} params.conversationId
 * @param {string} params.plate
 * @param {string} params.partDescription
 * @param {Object} params.vehicle
 * @param {string} [params.retryReason]
 * @returns {AutoLinksJobPayload}
 * @throws {Error} If validation fails
 */
export function createJobPayload(params) {
  const payload = {
    userId: params.userId,
    userPhone: params.userPhone,
    conversationId: params.conversationId,
    plate: params.plate,
    partDescription: params.partDescription,
    vehicle: params.vehicle,
    timestamp: Date.now(),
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

