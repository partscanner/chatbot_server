#!/usr/bin/env node
// Auto-Links Worker - Standalone worker process for async job processing

import { Worker } from 'bullmq';
import mongoose from 'mongoose';
import config from '../../config/runtimeEnv.js';
import { QUEUE_NAME, JOB_TYPES } from './jobTypes.js';
import { processAutoLinksJob } from './workerProcessor.js';
import { getRedisClient, closeRedis } from '../redis/client.js';

async function connectMongoDB() {
  console.log('[WORKER] Connecting to MongoDB...');
  console.log(`[WORKER]    Environment: ${config.appEnv}`);
  console.log(`[WORKER]    MongoDB URI: ${config.mongodb.uri ? '***configured***' : '(not set)'}`);
  
  try {
    await mongoose.connect(config.mongodb.uri);
    console.log('[WORKER] ✅ MongoDB connected');
    console.log(`[WORKER]    Database: ${mongoose.connection.name}`);
  } catch (err) {
    console.error('[WORKER] ❌ MongoDB connection failed:', err.message);
    throw err;
  }
}

function createWorker() {
  console.log('[WORKER] Creating BullMQ Worker...');
  console.log(`[WORKER]    Queue: ${QUEUE_NAME}`);
  console.log(`[WORKER]    Redis URL: ${config.redis.url}`);
  console.log(`[WORKER]    Concurrency: 1`);
  
  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      return await processAutoLinksJob(job);
    },
    {
      connection: {
        host: new URL(config.redis.url).hostname,
        port: parseInt(new URL(config.redis.url).port || '6379', 10),
        maxRetriesPerRequest: config.redis.maxRetriesPerRequest,
        connectTimeout: config.redis.connectTimeout,
      },
      concurrency: 1,
    }
  );
  
  worker.on('ready', () => {
    console.log('[WORKER] ✅ Worker ready - listening for jobs...');
  });
  
  worker.on('active', (job) => {
    console.log(`[WORKER] 🔄 Job active: ${job.id}`);
  });
  
  worker.on('completed', (job, result) => {
    console.log(`[WORKER] ✅ Job completed: ${job.id}`);
    if (result?.alreadySent) {
      console.log(`[WORKER]    Result: Idempotent skip (already sent)`);
    } else {
      console.log(`[WORKER]    Result: ${JSON.stringify(result.result)}`);
    }
  });
  
  worker.on('failed', (job, err) => {
    console.error(`[WORKER] ❌ Job failed: ${job?.id}`);
    console.error(`[WORKER]    Error: ${err.message}`);
    console.error(`[WORKER]    Attempts: ${job?.attemptsMade || 0} of ${job?.opts?.attempts || 0}`);
  });
  
  worker.on('error', (err) => {
    console.error('[WORKER] ❌ Worker error:', err.message);
  });
  
  return worker;
}

// Waits for active jobs to finish before closing
async function shutdown(worker) {
  console.log('');
  console.log('[WORKER] 🛑 Shutting down gracefully...');
  
  try {
    if (worker) {
      console.log('[WORKER] Closing worker...');
      await worker.close();
      console.log('[WORKER] ✅ Worker closed');
    }
    
    if (mongoose.connection.readyState === 1) {
      console.log('[WORKER] Closing MongoDB connection...');
      await mongoose.connection.close();
      console.log('[WORKER] ✅ MongoDB closed');
    }
    
    console.log('[WORKER] Closing Redis connections...');
    await closeRedis();
    
    console.log('[WORKER] ✅ Shutdown complete');
    process.exit(0);
  } catch (err) {
    console.error('[WORKER] ❌ Error during shutdown:', err.message);
    process.exit(1);
  }
}

async function main() {
  console.log('╔══════════════════════════════════════════════════════════════════╗');
  console.log('║              AUTO-LINKS WORKER                                   ║');
  console.log('╚══════════════════════════════════════════════════════════════════╝');
  console.log('');
  console.log(`Environment:        ${config.appEnv}`);
  console.log(`Async Enabled:      ${config.autoLinks.asyncEnabled}`);
  console.log(`Redis URL:          ${config.redis.url || '(not configured)'}`);
  console.log('');
  
  if (!config.autoLinks.asyncEnabled) {
    console.error('❌ FATAL: AUTO_LINKS_ASYNC is disabled');
    console.error(`   Set AUTO_LINKS_ASYNC_ENABLED_${config.isProd ? 'PROD' : 'DEV'}=true in .env`);
    process.exit(1);
  }
  
  if (!config.redis.url) {
    console.error('❌ FATAL: Redis URL is not configured');
    console.error(`   Set REDIS_URL_${config.isProd ? 'PROD' : 'DEV'} in .env`);
    process.exit(1);
  }
  
  if (!config.mongodb.uri) {
    console.error('❌ FATAL: MongoDB URI is not configured');
    console.error(`   Set MONGODB_URI_${config.isProd ? 'PROD' : 'DEV'} in .env`);
    process.exit(1);
  }
  
  try {
    await connectMongoDB();
    
    console.log('[WORKER] Testing Redis connectivity...');
    const redis = getRedisClient();
    const pong = await redis.ping();
    console.log(`[WORKER] ✅ Redis PING: ${pong}`);
    
    const worker = createWorker();
    
    process.on('SIGTERM', () => shutdown(worker));
    process.on('SIGINT', () => shutdown(worker));
    
    console.log('');
    console.log('╔══════════════════════════════════════════════════════════════════╗');
    console.log('║  ✅ WORKER READY                                                 ║');
    console.log('║                                                                  ║');
    console.log('║  The worker is now listening for jobs in the auto-links queue.  ║');
    console.log('║  Press Ctrl+C to shutdown gracefully.                           ║');
    console.log('╚══════════════════════════════════════════════════════════════════╝');
    console.log('');
    console.log('🔍 HEALTH CHECK SUMMARY:');
    console.log(`   Environment:      ${config.appEnv}`);
    console.log(`   Async Enabled:    ${config.autoLinks.asyncEnabled}`);
    console.log(`   MongoDB:          ✅ Connected (${mongoose.connection.name})`);
    console.log(`   Redis:            ✅ Connected (${config.redis.url})`);
    console.log(`   Queue:            ✅ Subscribed (${QUEUE_NAME})`);
    console.log(`   Concurrency:      1`);
    console.log('');
    
  } catch (err) {
    console.error('');
    console.error('╔══════════════════════════════════════════════════════════════════╗');
    console.error('║  ❌ WORKER FAILED TO START                                       ║');
    console.error('╚══════════════════════════════════════════════════════════════════╝');
    console.error('');
    console.error(err.stack || err.message);
    console.error('');
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

export default { main };
