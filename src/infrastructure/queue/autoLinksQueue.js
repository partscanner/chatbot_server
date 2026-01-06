import { Queue } from 'bullmq';
import config from '../../config/runtimeEnv.js';
import { QUEUE_NAME } from './jobTypes.js';

let queueInstance = null;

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
      removeOnComplete: false,
      removeOnFail: false,
    },
  });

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

export function getAutoLinksQueue() {
  if (!queueInstance) {
    queueInstance = createQueue();
  }

  return queueInstance;
}

export function isQueueAvailable() {
  return config.autoLinks.asyncEnabled && !!config.redis.url;
}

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

export async function closeQueue() {
  if (queueInstance) {
    console.log('[QUEUE] Closing auto-links queue...');
    await queueInstance.close();
    queueInstance = null;
    console.log('[QUEUE] ✅ Queue closed');
  }
}

export async function pauseQueue() {
  if (queueInstance) {
    await queueInstance.pause();
    console.log('[QUEUE] ⏸️  Queue paused');
  }
}

export async function resumeQueue() {
  if (queueInstance) {
    await queueInstance.resume();
    console.log('[QUEUE] ▶️  Queue resumed');
  }
}

export async function drainQueue() {
  if (queueInstance) {
    await queueInstance.drain();
    console.log('[QUEUE] 🗑️  Queue drained (all jobs removed)');
  }
}

