#!/usr/bin/env node
/**
 * Auto-Links Worker Entrypoint
 * 
 * Phase 2: Standalone worker process for consuming auto-links jobs
 * 
 * This worker:
 * - Connects to MongoDB
 * - Creates BullMQ Worker instance
 * - Registers job processor
 * - Logs health check on boot
 * - Supports graceful shutdown
 * 
 * Usage:
 *   APP_ENV=development node src/infrastructure/queue/worker.js
 *   npm run worker
 * 
 * Environment Variables:
 *   APP_ENV - development | production (required)
 *   REDIS_URL_DEV / REDIS_URL_PROD - Redis connection string (required)
 *   MONGODB_URI_DEV / MONGODB_URI_PROD - MongoDB connection string (required)
 *   AUTO_LINKS_ASYNC_ENABLED_DEV/PROD - Feature flag (must be true)
 */

import { Worker } from 'bullmq';
import mongoose from 'mongoose';
import config from '../../config/runtimeEnv.js';
import { QUEUE_NAME, JOB_TYPES } from './jobTypes.js';
import { processAutoLinksJob } from './workerProcessor.js';
import { getRedisClient, closeRedis } from '../redis/client.js';

/**
 * Connect to MongoDB
 */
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

/**
 * Create BullMQ Worker
 */
function createWorker() {
  console.log('[WORKER] Creating BullMQ Worker...');
  console.log(`[WORKER]    Queue: ${QUEUE_NAME}`);
  console.log(`[WORKER]    Redis URL: ${config.redis.url}`);
  console.log(`[WORKER]    Concurrency: 1`);
  
  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      // Process job
      return await processAutoLinksJob(job);
    },
    {
      connection: {
        host: new URL(config.redis.url).hostname,
        port: parseInt(new URL(config.redis.url).port || '6379', 10),
        maxRetriesPerRequest: config.redis.maxRetriesPerRequest,
        connectTimeout: config.redis.connectTimeout,
      },
      concurrency: 1, // Process one job at a time for safety
    }
  );
  
  // Event handlers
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

/**
 * Graceful shutdown
 */
async function shutdown(worker) {
  console.log('');
  console.log('[WORKER] 🛑 Shutting down gracefully...');
  
  try {
    // Close worker (waits for active jobs to finish)
    if (worker) {
      console.log('[WORKER] Closing worker...');
      await worker.close();
      console.log('[WORKER] ✅ Worker closed');
    }
    
    // Close MongoDB
    if (mongoose.connection.readyState === 1) {
      console.log('[WORKER] Closing MongoDB connection...');
      await mongoose.connection.close();
      console.log('[WORKER] ✅ MongoDB closed');
    }
    
    // Close Redis
    console.log('[WORKER] Closing Redis connections...');
    await closeRedis();
    
    console.log('[WORKER] ✅ Shutdown complete');
    process.exit(0);
  } catch (err) {
    console.error('[WORKER] ❌ Error during shutdown:', err.message);
    process.exit(1);
  }
}

/**
 * Main entry point
 */
async function main() {
  console.log('╔══════════════════════════════════════════════════════════════════╗');
  console.log('║              AUTO-LINKS WORKER                                   ║');
  console.log('╚══════════════════════════════════════════════════════════════════╝');
  console.log('');
  console.log(`Environment:        ${config.appEnv}`);
  console.log(`Async Enabled:      ${config.autoLinks.asyncEnabled}`);
  console.log(`Redis URL:          ${config.redis.url || '(not configured)'}`);
  console.log('');
  
  // Pre-flight checks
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
    // Connect to MongoDB
    await connectMongoDB();
    
    // Verify Redis connectivity
    console.log('[WORKER] Testing Redis connectivity...');
    const redis = getRedisClient();
    const pong = await redis.ping();
    console.log(`[WORKER] ✅ Redis PING: ${pong}`);
    
    // Create worker
    const worker = createWorker();
    
    // Register shutdown handlers
    process.on('SIGTERM', () => shutdown(worker));
    process.on('SIGINT', () => shutdown(worker));
    
    // Health check complete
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

// Run if executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

export default { main };

