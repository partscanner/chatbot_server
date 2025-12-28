/**
 * Auto-Links Queue Module
 * 
 * Phase 1: BullMQ queue setup for async auto-links delivery
 * 
 * Features:
 * - Lazy singleton Queue instance
 * - Uses Redis connection from config
 * - Only available when AUTO_LINKS_ASYNC_ENABLED is true
 * - Fail-fast error handling
 * - Graceful shutdown support
 * 
 * Usage:
 *   import { getAutoLinksQueue, closeQueue } from './infrastructure/queue/autoLinksQueue.js';
 *   
 *   const queue = getAutoLinksQueue();
 *   await queue.add('auto-links-send', payload);
 */

import { Queue } from 'bullmq';
import config from '../../config/runtimeEnv.js';
import { QUEUE_NAME } from './jobTypes.js';

/**
 * @type {Queue | null}
 */
let queueInstance = null;

/**
 * Create BullMQ Queue instance
 * @returns {Queue}
 */
function createQueue() {
  if (!config.autoLinks.asyncEnabled) {
    throw new Error(
      'Cannot create auto-links queue: AUTO_LINKS_ASYNC is disabled. ' +
      `Set AUTO_LINKS_ASYNC_ENABLED_${config.isProd ? 'PROD' : 'DEV'}=true in .env`
    );
  }

  if (!config.redis.url) {
    throw new Error(
      'Cannot create auto-links queue: Redis URL is not configured. ' +
      `Set REDIS_URL_${config.isProd ? 'PROD' : 'DEV'} in .env`
    );
  }

  console.log(`[QUEUE] Creating auto-links queue: ${QUEUE_NAME}`);
  console.log(`[QUEUE] Redis URL: ${config.redis.url}`);

  const queue = new Queue(QUEUE_NAME, {
    connection: {
      host: new URL(config.redis.url).hostname,
      port: parseInt(new URL(config.redis.url).port || '6379', 10),
      maxRetriesPerRequest: config.redis.maxRetriesPerRequest,
      connectTimeout: config.redis.connectTimeout,
    },
    defaultJobOptions: {
      // Jobs are removed via jobTypes.js JOB_OPTIONS
      // This is just the queue-level default
      removeOnComplete: false,
      removeOnFail: false,
    },
  });

  // Event handlers for monitoring
  queue.on('error', (err) => {
    console.error('[QUEUE] ❌ Queue error:', err.message);
  });

  queue.on('waiting', (job) => {
    console.log(`[QUEUE] ⏳ Job waiting: ${job.id}`);
  });

  queue.on('active', (job) => {
    console.log(`[QUEUE] 🔄 Job active: ${job.id}`);
  });

  queue.on('completed', (job) => {
    console.log(`[QUEUE] ✅ Job completed: ${job.id}`);
  });

  queue.on('failed', (job, err) => {
    console.error(`[QUEUE] ❌ Job failed: ${job?.id}`, err.message);
  });

  console.log('[QUEUE] ✅ Auto-links queue created');

  return queue;
}

/**
 * Get the shared auto-links Queue instance (lazy singleton)
 * @returns {Queue}
 * @throws {Error} If async auto-links is disabled or Redis is not configured
 */
export function getAutoLinksQueue() {
  if (!queueInstance) {
    queueInstance = createQueue();
  }

  return queueInstance;
}

/**
 * Check if the queue is available (async enabled + Redis configured)
 * @returns {boolean}
 */
export function isQueueAvailable() {
  return config.autoLinks.asyncEnabled && !!config.redis.url;
}

/**
 * Get queue status
 * @returns {Promise<Object>} Queue status object
 */
export async function getQueueStatus() {
  if (!isQueueAvailable()) {
    return {
      available: false,
      reason: !config.autoLinks.asyncEnabled
        ? 'AUTO_LINKS_ASYNC is disabled'
        : 'Redis URL is not configured',
    };
  }

  try {
    const queue = getAutoLinksQueue();
    const counts = await queue.getJobCounts();

    return {
      available: true,
      name: QUEUE_NAME,
      counts: {
        waiting: counts.waiting || 0,
        active: counts.active || 0,
        completed: counts.completed || 0,
        failed: counts.failed || 0,
        delayed: counts.delayed || 0,
      },
    };
  } catch (err) {
    return {
      available: false,
      reason: `Queue error: ${err.message}`,
    };
  }
}

/**
 * Gracefully close the queue
 * @returns {Promise<void>}
 */
export async function closeQueue() {
  if (queueInstance) {
    console.log('[QUEUE] Closing auto-links queue...');
    await queueInstance.close();
    queueInstance = null;
    console.log('[QUEUE] ✅ Queue closed');
  }
}

/**
 * Pause the queue (stop processing jobs)
 * @returns {Promise<void>}
 */
export async function pauseQueue() {
  if (queueInstance) {
    await queueInstance.pause();
    console.log('[QUEUE] ⏸️  Queue paused');
  }
}

/**
 * Resume the queue (start processing jobs)
 * @returns {Promise<void>}
 */
export async function resumeQueue() {
  if (queueInstance) {
    await queueInstance.resume();
    console.log('[QUEUE] ▶️  Queue resumed');
  }
}

/**
 * Drain the queue (remove all jobs)
 * WARNING: This removes all jobs without processing them
 * @returns {Promise<void>}
 */
export async function drainQueue() {
  if (queueInstance) {
    await queueInstance.drain();
    console.log('[QUEUE] 🗑️  Queue drained (all jobs removed)');
  }
}

