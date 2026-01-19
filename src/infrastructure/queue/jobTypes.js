export const JOB_TYPES = {
  AUTO_LINKS_SEND: 'auto-links-send',
};

export const QUEUE_NAME = 'auto-links';

// Immediate removal on completion/failure to prevent blocking future requests with deterministic jobIds
export const JOB_OPTIONS = {
  attempts: 3,
  
  backoff: {
    type: 'exponential',
    delay: 10000,
  },
  
  removeOnComplete: true,
  removeOnFail: true,
};

export function generateIdempotencyKey(userId, partDescription) {
  const normalized = partDescription
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
  
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    const char = normalized.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  
  const userIdSuffix = userId.slice(-8);
  return `autolinks:${userIdSuffix}:${Math.abs(hash)}`;
}

export function generateJobId(userId, partDescription) {
  return generateIdempotencyKey(userId, partDescription);
}

export function validateJobPayload(payload) {
  const errors = [];
  
  if (!payload || typeof payload !== 'object') {
    return { valid: false, errors: ['Payload must be an object'] };
  }
  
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

