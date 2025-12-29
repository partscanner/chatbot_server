/**
 * Custom error class for enqueue failures
 * 
 * Phase 1c: Structured errors that include requestId for panel tracking
 * 
 * Allows webhook (Phase 2) to:
 * - Respond with panel URL even when enqueue fails
 * - Provide consistent error codes to users
 * - Maintain end-to-end observability
 */
export class EnqueueError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'EnqueueError';
    this.code = code;
    this.requestId = details.requestId || null;
    this.idempotencyKey = details.idempotencyKey || null;
    this.jobId = details.jobId || null;
    this.originalError = details.originalError || null;
    
    // Capture stack trace
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, EnqueueError);
    }
  }
  
  /**
   * Check if this error has a requestId (panel trackable)
   */
  hasRequestId() {
    return this.requestId !== null;
  }
  
  /**
   * Get details for logging
   */
  toLogObject() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      requestId: this.requestId,
      idempotencyKey: this.idempotencyKey,
      jobId: this.jobId,
      originalError: this.originalError?.message || null,
    };
  }
}

/**
 * Standard error codes for enqueue failures
 */
export const ENQUEUE_ERROR_CODES = {
  QUEUE_UNAVAILABLE: 'QUEUE_UNAVAILABLE',
  MONGO_UNAVAILABLE: 'MONGO_UNAVAILABLE',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  PAYLOAD_INVALID: 'PAYLOAD_INVALID', // Job payload failed validation
  ENQUEUE_ERROR: 'ENQUEUE_ERROR',
  DUPLICATE_INCONSISTENCY: 'DUPLICATE_INCONSISTENCY', // Phase 1c: duplicate job but no active request
};

