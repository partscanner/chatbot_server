import Redis from 'ioredis';
import config from '../../config/runtimeEnv.js';

let redisClient = null;
let redisSubscriber = null;
let redisPublisher = null;

function createRedisClient() {
  if (!config.redis.url) {
    throw new Error('Redis URL is not configured. Check your environment variables.');
  }

  const client = new Redis(config.redis.url, {
    maxRetriesPerRequest: config.redis.maxRetriesPerRequest,
    connectTimeout: config.redis.connectTimeout,
    retryStrategy(times) {
      const delay = Math.min(times * 50, 3000);
      return delay;
    },
    enableReadyCheck: true,
    lazyConnect: false,
  });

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

export function getRedisClient() {
  if (!config.autoLinks.asyncEnabled) {
    throw new Error('Redis client requested but AUTO_LINKS_ASYNC is disabled');
  }

  if (!redisClient) {
    redisClient = createRedisClient();
  }

  return redisClient;
}

export function getRedisSubscriber() {
  if (!config.autoLinks.asyncEnabled) {
    throw new Error('Redis subscriber requested but AUTO_LINKS_ASYNC is disabled');
  }

  if (!redisSubscriber) {
    redisSubscriber = createRedisClient();
  }

  return redisSubscriber;
}

export function getRedisPublisher() {
  if (!config.autoLinks.asyncEnabled) {
    throw new Error('Redis publisher requested but AUTO_LINKS_ASYNC is disabled');
  }

  if (!redisPublisher) {
    redisPublisher = createRedisClient();
  }

  return redisPublisher;
}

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

    setTimeout(() => {
      publisher.publish(testChannel, testMessage);
    }, 100);
  });
}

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

export function getRedisStatus() {
  return {
    asyncEnabled: config.autoLinks.asyncEnabled,
    clientConnected: redisClient?.status === 'ready',
    subscriberConnected: redisSubscriber?.status === 'ready',
    publisherConnected: redisPublisher?.status === 'ready',
    url: config.redis.url ? '***configured***' : '(not set)',
  };
}

