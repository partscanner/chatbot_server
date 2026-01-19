export class EnqueueError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'EnqueueError';
    this.code = code;
    this.requestId = details.requestId || null;
    this.idempotencyKey = details.idempotencyKey || null;
    this.jobId = details.jobId || null;
    this.originalError = details.originalError || null;
    
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, EnqueueError);
    }
  }
  
  hasRequestId() {
    return this.requestId !== null;
  }
  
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

export const ENQUEUE_ERROR_CODES = {
  QUEUE_UNAVAILABLE: 'QUEUE_UNAVAILABLE',
  MONGO_UNAVAILABLE: 'MONGO_UNAVAILABLE',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  PAYLOAD_INVALID: 'PAYLOAD_INVALID',
  ENQUEUE_ERROR: 'ENQUEUE_ERROR',
  DUPLICATE_INCONSISTENCY: 'DUPLICATE_INCONSISTENCY',
};

