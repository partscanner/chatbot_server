import config from '../../config/runtimeEnv.js';
import { getRedisClient } from '../redis/client.js';
import { DOMAIN_EVENTS_CHANNEL, validateEventPayload } from './eventTypes.js';

export async function publishEvent(event) {
  console.log('[EVENTS] 📤 Publishing domain event');
  console.log(`[EVENTS]    Type: ${event.eventType}`);
  console.log(`[EVENTS]    ConversationId: ${event.conversationId}`);
  console.log(`[EVENTS]    JobId: ${event.jobId || 'N/A'}`);
  console.log(`[EVENTS]    Channel: ${DOMAIN_EVENTS_CHANNEL}`);
  
  const validation = validateEventPayload(event);
  if (!validation.valid) {
    console.error('[EVENTS] ❌ Invalid event payload:', validation.errors);
    return {
      success: false,
      error: `Invalid event payload: ${validation.errors.join(', ')}`
    };
  }
  
  try {
    const redis = getRedisClient();
    const startTime = Date.now();
    
    const payload = JSON.stringify(event);
    
    const subscriberCount = await redis.publish(DOMAIN_EVENTS_CHANNEL, payload);
    
    const duration = Date.now() - startTime;
    
    console.log(`[EVENTS] ✅ Event published (${duration}ms)`);
    console.log(`[EVENTS]    Subscribers notified: ${subscriberCount}`);
    console.log(`[EVENTS]    Payload size: ${payload.length} bytes`);
    
    if (subscriberCount === 0) {
      console.warn('[EVENTS] ⚠️  WARNING: No subscribers listening (event will be lost)');
      console.warn('[EVENTS]    Ensure web server is running and subscriber is active');
    }
    
    return {
      success: true,
      subscriberCount
    };
    
  } catch (err) {
    console.error('[EVENTS] ❌ Failed to publish event:', err.message);
    console.error('[EVENTS]    Stack:', err.stack);
    
    return {
      success: false,
      error: err.message
    };
  }
}

export async function publishEventWithRetry(event, options = {}) {
  const { maxRetries = 3, retryDelay = 1000 } = options;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const result = await publishEvent(event);
    
    if (result.success) {
      return {
        ...result,
        attempts: attempt
      };
    }
    
    if (result.error?.includes('Invalid event payload')) {
      return {
        ...result,
        attempts: attempt
      };
    }
    
    if (attempt === maxRetries) {
      return {
        ...result,
        attempts: attempt
      };
    }
    
    console.log(`[EVENTS] Retrying in ${retryDelay}ms... (attempt ${attempt + 1}/${maxRetries})`);
    await new Promise(resolve => setTimeout(resolve, retryDelay));
  }
}

export function getPublisherStats() {
  return {
    channel: DOMAIN_EVENTS_CHANNEL,
    redisUrl: config.redis.url,
    environment: config.appEnv
  };
}

