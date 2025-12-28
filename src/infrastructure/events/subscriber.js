/**
 * Domain Event Subscriber
 * 
 * Phase 3: Subscribes to Redis Pub/Sub domain events and emits Socket.IO updates
 * 
 * The web server uses this to listen for events published by workers and propagate
 * them to the agent dashboard via Socket.IO.
 * 
 * Usage:
 *   import { startDomainEventSubscriber } from './subscriber.js';
 *   
 *   // In server.js, after io is created:
 *   await startDomainEventSubscriber({ io });
 */

import Redis from 'ioredis';
import config from '../../config/runtimeEnv.js';
import { DOMAIN_EVENTS_CHANNEL, CONVERSATION_UPDATED, validateEventPayload } from './eventTypes.js';

// Subscriber Redis client (separate from main client, required for Pub/Sub)
let subscriberClient = null;
let isSubscribed = false;
let ioInstance = null;

/**
 * Start domain event subscriber
 * 
 * Subscribes to Redis Pub/Sub channel and handles incoming events.
 * 
 * @param {Object} params
 * @param {Object} params.io - Socket.IO server instance
 * @returns {Promise<{ success: boolean, error?: string }>}
 */
export async function startDomainEventSubscriber({ io }) {
  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('[SUBSCRIBER] Starting domain event subscriber');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`[SUBSCRIBER]    Environment: ${config.appEnv}`);
  console.log(`[SUBSCRIBER]    Redis URL: ${config.redis.url}`);
  console.log(`[SUBSCRIBER]    Channel: ${DOMAIN_EVENTS_CHANNEL}`);
  console.log('');
  
  if (isSubscribed) {
    console.warn('[SUBSCRIBER] ⚠️  Already subscribed, skipping');
    return { success: true };
  }
  
  if (!io) {
    console.error('[SUBSCRIBER] ❌ Socket.IO instance not provided');
    return { success: false, error: 'Socket.IO instance required' };
  }
  
  // Store io instance for event handlers
  ioInstance = io;
  
  try {
    // Create dedicated Redis client for Pub/Sub
    // (ioredis requires separate client for subscriber)
    const redisUrl = new URL(config.redis.url);
    
    subscriberClient = new Redis({
      host: redisUrl.hostname,
      port: parseInt(redisUrl.port || '6379', 10),
      maxRetriesPerRequest: config.redis.maxRetriesPerRequest,
      connectTimeout: config.redis.connectTimeout,
      retryStrategy(times) {
        const delay = Math.min(times * 50, 2000);
        console.log(`[SUBSCRIBER] Reconnecting in ${delay}ms...`);
        return delay;
      }
    });
    
    // Handle connection events
    subscriberClient.on('connect', () => {
      console.log('[SUBSCRIBER] ✅ Connected to Redis');
    });
    
    subscriberClient.on('ready', () => {
      console.log('[SUBSCRIBER] ✅ Redis client ready');
    });
    
    subscriberClient.on('error', (err) => {
      console.error('[SUBSCRIBER] ❌ Redis error:', err.message);
    });
    
    subscriberClient.on('close', () => {
      console.log('[SUBSCRIBER] 🔌 Redis connection closed');
      isSubscribed = false;
    });
    
    subscriberClient.on('reconnecting', () => {
      console.log('[SUBSCRIBER] 🔄 Reconnecting to Redis...');
    });
    
    // Subscribe to domain events channel
    await subscriberClient.subscribe(DOMAIN_EVENTS_CHANNEL);
    isSubscribed = true;
    
    console.log('[SUBSCRIBER] ✅ Subscribed to channel');
    console.log('');
    console.log('═══════════════════════════════════════════════════════════════');
    console.log('[SUBSCRIBER] 🎧 Listening for domain events...');
    console.log('═══════════════════════════════════════════════════════════════');
    console.log('');
    
    // Handle incoming messages
    subscriberClient.on('message', async (channel, message) => {
      await handleMessage(channel, message);
    });
    
    return { success: true };
    
  } catch (err) {
    console.error('[SUBSCRIBER] ❌ Failed to start subscriber:', err.message);
    console.error('[SUBSCRIBER]    Stack:', err.stack);
    
    return {
      success: false,
      error: err.message
    };
  }
}

/**
 * Handle incoming message from Redis Pub/Sub
 * 
 * @param {string} channel - Redis channel name
 * @param {string} message - JSON-encoded event payload
 */
async function handleMessage(channel, message) {
  console.log('[SUBSCRIBER] 📨 Message received');
  console.log(`[SUBSCRIBER]    Channel: ${channel}`);
  console.log(`[SUBSCRIBER]    Size: ${message.length} bytes`);
  
  try {
    // Parse event payload
    const event = JSON.parse(message);
    
    console.log(`[SUBSCRIBER]    Event type: ${event.eventType}`);
    console.log(`[SUBSCRIBER]    ConversationId: ${event.conversationId}`);
    console.log(`[SUBSCRIBER]    JobId: ${event.jobId || 'N/A'}`);
    
    // Validate payload
    const validation = validateEventPayload(event);
    if (!validation.valid) {
      console.error('[SUBSCRIBER] ❌ Invalid event payload:', validation.errors);
      return;
    }
    
    // Route to appropriate handler
    switch (event.eventType) {
      case CONVERSATION_UPDATED:
        await handleConversationUpdated(event);
        break;
        
      default:
        console.warn(`[SUBSCRIBER] ⚠️  Unknown event type: ${event.eventType}`);
    }
    
  } catch (err) {
    console.error('[SUBSCRIBER] ❌ Error handling message:', err.message);
    console.error('[SUBSCRIBER]    Raw message:', message.substring(0, 200));
    console.error('[SUBSCRIBER]    Stack:', err.stack);
  }
}

/**
 * Handle CONVERSATION_UPDATED event
 * 
 * Emits Socket.IO event to agent dashboard
 * 
 * @param {Object} event - Domain event payload
 */
async function handleConversationUpdated(event) {
  console.log('[SUBSCRIBER] 🔄 Handling CONVERSATION_UPDATED');
  console.log(`[SUBSCRIBER]    ConversationId: ${event.conversationId}`);
  console.log(`[SUBSCRIBER]    Status: ${event.data.status}`);
  console.log(`[SUBSCRIBER]    Results count: ${event.data.resultsCount}`);
  
  try {
    // Emit Socket.IO event to agent dashboard
    // Use the same pattern as existing socket emissions in the repo
    const socketEventName = 'preHandoffResult';
    const socketPayload = {
      conversationId: event.conversationId,
      ...event.data.preHandoff
    };
    
    // Emit to all connected clients in the agent namespace
    // (matching existing socket.service.js pattern)
    ioInstance.emit(socketEventName, socketPayload);
    
    console.log('[SUBSCRIBER] ✅ Socket.IO event emitted');
    console.log(`[SUBSCRIBER]    Event: ${socketEventName}`);
    console.log(`[SUBSCRIBER]    ConversationId: ${event.conversationId}`);
    
  } catch (err) {
    console.error('[SUBSCRIBER] ❌ Failed to emit Socket.IO event:', err.message);
    console.error('[SUBSCRIBER]    Stack:', err.stack);
  }
}

/**
 * Stop domain event subscriber
 * 
 * Gracefully unsubscribes and closes Redis connection
 * 
 * @returns {Promise<{ success: boolean }>}
 */
export async function stopDomainEventSubscriber() {
  console.log('[SUBSCRIBER] 🛑 Stopping domain event subscriber...');
  
  try {
    if (subscriberClient && isSubscribed) {
      await subscriberClient.unsubscribe(DOMAIN_EVENTS_CHANNEL);
      console.log('[SUBSCRIBER] ✅ Unsubscribed from channel');
    }
    
    if (subscriberClient) {
      await subscriberClient.quit();
      subscriberClient = null;
      console.log('[SUBSCRIBER] ✅ Redis connection closed');
    }
    
    isSubscribed = false;
    ioInstance = null;
    
    return { success: true };
    
  } catch (err) {
    console.error('[SUBSCRIBER] ❌ Error stopping subscriber:', err.message);
    return { success: false };
  }
}

/**
 * Get subscriber status (for debugging/health checks)
 * 
 * @returns {Object} Status object
 */
export function getSubscriberStatus() {
  return {
    isSubscribed,
    channel: DOMAIN_EVENTS_CHANNEL,
    hasIoInstance: ioInstance !== null,
    redisConnected: subscriberClient?.status === 'ready'
  };
}

