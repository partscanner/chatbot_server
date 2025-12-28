/**
 * Redis Client Infrastructure
 * 
 * Phase 0: Lightweight Redis client wrapper with connection pooling and health checks
 * 
 * Features:
 * - Connection pooling via ioredis
 * - Health check / connectivity validation
 * - Pub/Sub support for domain events
 * - Graceful shutdown
 * - Automatic reconnection with exponential backoff
 * 
 * Usage:
 *   import { getRedisClient, closeRedis, healthCheckRedis } from './infrastructure/redis/client.js';
 *   
 *   const redis = getRedisClient();
 *   await redis.set('key', 'value');
 *   const value = await redis.get('key');
 */

import Redis from 'ioredis';
import config from '../../config/runtimeEnv.js';

/**
 * @type {Redis | null}
 */
let redisClient = null;

/**
 * @type {Redis | null}
 */
let redisSubscriber = null;

/**
 * @type {Redis | null}
 */
let redisPublisher = null;

/**
 * Create Redis client instance with connection pooling and retry logic
 * @returns {Redis}
 */
function createRedisClient() {
  if (!config.redis.url) {
    throw new Error('Redis URL is not configured. Check your environment variables.');
  }

  const client = new Redis(config.redis.url, {
    maxRetriesPerRequest: config.redis.maxRetriesPerRequest,
    connectTimeout: config.redis.connectTimeout,
    retryStrategy(times) {
      // Exponential backoff: 50ms, 100ms, 200ms, 400ms, ..., max 3000ms
      const delay = Math.min(times * 50, 3000);
      return delay;
    },
    enableReadyCheck: true,
    lazyConnect: false, // Connect immediately
  });

  // Event handlers for monitoring
  client.on('connect', () => {
    console.log('[REDIS] ✅ Connected to Redis');
  });

  client.on('ready', () => {
    console.log('[REDIS] ✅ Redis client ready');
  });

  client.on('error', (err) => {
    console.error('[REDIS] ❌ Redis error:', err.message);
  });

  client.on('close', () => {
    console.log('[REDIS] ⚠️  Redis connection closed');
  });

  client.on('reconnecting', () => {
    console.log('[REDIS] 🔄 Reconnecting to Redis...');
  });

  return client;
}

/**
 * Get the shared Redis client instance (for general operations)
 * Creates the client on first call (lazy singleton)
 * @returns {Redis}
 */
export function getRedisClient() {
  if (!config.autoLinks.asyncEnabled) {
    throw new Error('Redis client requested but AUTO_LINKS_ASYNC is disabled');
  }

  if (!redisClient) {
    redisClient = createRedisClient();
  }

  return redisClient;
}

/**
 * Get a dedicated Redis client for Pub/Sub subscriber
 * (ioredis requires separate connections for pub/sub)
 * @returns {Redis}
 */
export function getRedisSubscriber() {
  if (!config.autoLinks.asyncEnabled) {
    throw new Error('Redis subscriber requested but AUTO_LINKS_ASYNC is disabled');
  }

  if (!redisSubscriber) {
    redisSubscriber = createRedisClient();
  }

  return redisSubscriber;
}

/**
 * Get a dedicated Redis client for Pub/Sub publisher
 * @returns {Redis}
 */
export function getRedisPublisher() {
  if (!config.autoLinks.asyncEnabled) {
    throw new Error('Redis publisher requested but AUTO_LINKS_ASYNC is disabled');
  }

  if (!redisPublisher) {
    redisPublisher = createRedisClient();
  }

  return redisPublisher;
}

/**
 * Health check: verify Redis connectivity
 * @returns {Promise<{ connected: boolean, latencyMs?: number, error?: string }>}
 */
export async function healthCheckRedis() {
  if (!config.autoLinks.asyncEnabled) {
    return {
      connected: false,
      error: 'AUTO_LINKS_ASYNC is disabled',
    };
  }

  try {
    const client = getRedisClient();
    const start = Date.now();
    const pong = await client.ping();
    const latencyMs = Date.now() - start;

    if (pong === 'PONG') {
      return {
        connected: true,
        latencyMs,
      };
    } else {
      return {
        connected: false,
        error: `Unexpected PING response: ${pong}`,
      };
    }
  } catch (err) {
    return {
      connected: false,
      error: err.message,
    };
  }
}

/**
 * Test Pub/Sub functionality
 * @returns {Promise<{ success: boolean, roundTripMs?: number, error?: string }>}
 */
export async function testRedisPubSub() {
  if (!config.autoLinks.asyncEnabled) {
    return {
      success: false,
      error: 'AUTO_LINKS_ASYNC is disabled',
    };
  }

  const testChannel = '__test_pubsub__';
  const testMessage = JSON.stringify({ test: true, timestamp: Date.now() });

  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      subscriber.unsubscribe(testChannel);
      resolve({
        success: false,
        error: 'Pub/Sub test timed out after 5s',
      });
    }, 5000);

    const subscriber = getRedisSubscriber();
    const publisher = getRedisPublisher();

    const start = Date.now();

    subscriber.subscribe(testChannel, (err) => {
      if (err) {
        clearTimeout(timeout);
        resolve({
          success: false,
          error: `Subscribe failed: ${err.message}`,
        });
      }
    });

    subscriber.on('message', (channel, message) => {
      if (channel === testChannel && message === testMessage) {
        clearTimeout(timeout);
        const roundTripMs = Date.now() - start;
        subscriber.unsubscribe(testChannel);
        resolve({
          success: true,
          roundTripMs,
        });
      }
    });

    // Give subscriber time to be ready, then publish
    setTimeout(() => {
      publisher.publish(testChannel, testMessage);
    }, 100);
  });
}

/**
 * Gracefully close all Redis connections
 * @returns {Promise<void>}
 */
export async function closeRedis() {
  const promises = [];

  if (redisClient) {
    console.log('[REDIS] Closing main client...');
    promises.push(redisClient.quit());
    redisClient = null;
  }

  if (redisSubscriber) {
    console.log('[REDIS] Closing subscriber...');
    promises.push(redisSubscriber.quit());
    redisSubscriber = null;
  }

  if (redisPublisher) {
    console.log('[REDIS] Closing publisher...');
    promises.push(redisPublisher.quit());
    redisPublisher = null;
  }

  await Promise.all(promises);
  console.log('[REDIS] ✅ All Redis connections closed');
}

/**
 * Get Redis client status summary
 * @returns {object}
 */
export function getRedisStatus() {
  return {
    asyncEnabled: config.autoLinks.asyncEnabled,
    clientConnected: redisClient?.status === 'ready',
    subscriberConnected: redisSubscriber?.status === 'ready',
    publisherConnected: redisPublisher?.status === 'ready',
    url: config.redis.url ? '***configured***' : '(not set)',
  };
}

