/**
 * Domain Event Publisher
 * 
 * Phase 3: Publishes domain events to Redis Pub/Sub
 * 
 * Workers use this to publish events (e.g., CONVERSATION_UPDATED) that the
 * web server subscribes to and propagates to Socket.IO clients.
 * 
 * Usage:
 *   import { publishEvent } from './publisher.js';
 *   import { CONVERSATION_UPDATED, createConversationUpdatedEvent } from './eventTypes.js';
 *   
 *   const event = createConversationUpdatedEvent({ conversationId, preHandoffResult });
 *   await publishEvent(event);
 */

import config from '../../config/runtimeEnv.js';
import { getRedisClient } from '../redis/client.js';
import { DOMAIN_EVENTS_CHANNEL, validateEventPayload } from './eventTypes.js';

/**
 * Publish a domain event to Redis Pub/Sub
 * 
 * @param {Object} event - Event payload (must conform to DomainEvent contract)
 * @returns {Promise<{ success: boolean, error?: string, subscriberCount?: number }>}
 */
export async function publishEvent(event) {
  console.log('[EVENTS] 📤 Publishing domain event');
  console.log(`[EVENTS]    Type: ${event.eventType}`);
  console.log(`[EVENTS]    ConversationId: ${event.conversationId}`);
  console.log(`[EVENTS]    JobId: ${event.jobId || 'N/A'}`);
  console.log(`[EVENTS]    Channel: ${DOMAIN_EVENTS_CHANNEL}`);
  
  // Validate payload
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
    
    // Serialize event to JSON
    const payload = JSON.stringify(event);
    
    // Publish to Redis channel
    // Returns number of subscribers that received the message
    const subscriberCount = await redis.publish(DOMAIN_EVENTS_CHANNEL, payload);
    
    const duration = Date.now() - startTime;
    
    console.log(`[EVENTS] ✅ Event published (${duration}ms)`);
    console.log(`[EVENTS]    Subscribers notified: ${subscriberCount}`);
    console.log(`[EVENTS]    Payload size: ${payload.length} bytes`);
    
    // Log warning if no subscribers (event will be lost)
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

/**
 * Publish event with automatic retry on transient failures
 * 
 * @param {Object} event - Event payload
 * @param {Object} options - Retry options
 * @param {number} options.maxRetries - Maximum retry attempts (default: 3)
 * @param {number} options.retryDelay - Delay between retries in ms (default: 1000)
 * @returns {Promise<{ success: boolean, error?: string, attempts?: number }>}
 */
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
    
    // Don't retry if validation failed (permanent error)
    if (result.error?.includes('Invalid event payload')) {
      return {
        ...result,
        attempts: attempt
      };
    }
    
    // Last attempt - return error
    if (attempt === maxRetries) {
      return {
        ...result,
        attempts: attempt
      };
    }
    
    // Wait before retry
    console.log(`[EVENTS] Retrying in ${retryDelay}ms... (attempt ${attempt + 1}/${maxRetries})`);
    await new Promise(resolve => setTimeout(resolve, retryDelay));
  }
}

/**
 * Get publisher stats (for debugging)
 * 
 * @returns {Object} Stats object
 */
export function getPublisherStats() {
  return {
    channel: DOMAIN_EVENTS_CHANNEL,
    redisUrl: config.redis.url,
    environment: config.appEnv
  };
}

