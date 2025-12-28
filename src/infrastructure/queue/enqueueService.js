/**
 * Auto-Links Enqueue Service
 * 
 * Phase 1: High-level enqueue function for auto-links jobs
 * 
 * This service provides a clean interface for application code to enqueue
 * auto-links jobs without directly interacting with BullMQ.
 * 
 * Features:
 * - Validates inputs before enqueueing
 * - Generates deterministic job IDs for idempotency
 * - Applies sensible retry/backoff policies
 * - Provides fallback to synchronous processing when async is disabled
 * - Structured logging for debugging
 * 
 * Usage:
 *   import { enqueueAutoLinksSend } from './infrastructure/queue/enqueueService.js';
 *   
 *   await enqueueAutoLinksSend({
 *     userId: user._id.toString(),
 *     userPhone: user.phone,
 *     conversationId: conversation._id.toString(),
 *     plate: '12345678',
 *     partDescription: 'bumper',
 *     vehicle: { manufacturer: 'Toyota', year: '2020' }
 *   });
 */

import config from '../../config/runtimeEnv.js';
import { getAutoLinksQueue, isQueueAvailable } from './autoLinksQueue.js';
import {
  JOB_TYPES,
  JOB_OPTIONS,
  createJobPayload,
  generateJobId,
} from './jobTypes.js';

/**
 * Enqueue auto-links send job
 * 
 * @param {Object} params
 * @param {string} params.userId - User MongoDB ObjectId (hex string)
 * @param {string} params.userPhone - User's phone number
 * @param {string} params.conversationId - Conversation MongoDB ObjectId (hex string)
 * @param {string} params.plate - Vehicle license plate
 * @param {string} params.partDescription - Part description text
 * @param {Object} params.vehicle - Vehicle information
 * @param {string} params.vehicle.manufacturer - Vehicle manufacturer/make
 * @param {string} params.vehicle.year - Vehicle year
 * @param {string} [params.vehicle.model] - Vehicle model (optional)
 * @param {string} [params.vehicle.color] - Vehicle color (optional)
 * @param {string} [params.vehicle.kinui_mishari] - Commercial description (optional)
 * @returns {Promise<{ jobId: string, enqueued: boolean, mode: 'async' | 'sync' }>}
 * @throws {Error} If validation fails or queue operation fails
 */
export async function enqueueAutoLinksSend(params) {
  const startTime = Date.now();

  // Check if async is available
  if (!isQueueAvailable()) {
    console.log('[ENQUEUE] ⚠️  Async auto-links is disabled, will use synchronous fallback');
    
    return {
      jobId: null,
      enqueued: false,
      mode: 'sync',
    };
  }

  // Validate and create payload
  let payload;
  try {
    payload = createJobPayload(params);
  } catch (err) {
    console.error('[ENQUEUE] ❌ Invalid job payload:', err.message);
    throw err;
  }

  // Generate deterministic job ID for idempotency
  const jobId = generateJobId(params.conversationId, params.partDescription);

  console.log('[ENQUEUE] 📋 Enqueueing auto-links job');
  console.log(`[ENQUEUE]    JobId: ${jobId}`);
  console.log(`[ENQUEUE]    User: ${payload.userPhone}`);
  console.log(`[ENQUEUE]    Plate: ${payload.plate}`);
  console.log(`[ENQUEUE]    Part: ${payload.partDescription}`);

  try {
    const queue = getAutoLinksQueue();

    // Add job to queue with idempotency and retry options
    const job = await queue.add(
      JOB_TYPES.AUTO_LINKS_SEND,
      payload,
      {
        jobId, // Deterministic ID for idempotency
        attempts: JOB_OPTIONS.attempts,
        backoff: JOB_OPTIONS.backoff,
        removeOnComplete: JOB_OPTIONS.removeOnComplete,
        removeOnFail: JOB_OPTIONS.removeOnFail,
      }
    );

    const elapsedMs = Date.now() - startTime;

    console.log(`[ENQUEUE] ✅ Job enqueued successfully (${elapsedMs}ms)`);
    console.log(`[ENQUEUE]    BullMQ Job ID: ${job.id}`);
    console.log(`[ENQUEUE]    Status: ${await job.getState()}`);

    return {
      jobId: job.id,
      enqueued: true,
      mode: 'async',
    };
  } catch (err) {
    console.error('[ENQUEUE] ❌ Failed to enqueue job:', err.message);
    
    // If enqueueing fails, we could either:
    // 1. Throw error and let caller handle fallback
    // 2. Automatically fallback to sync (risky - might hide queue issues)
    // 
    // We choose option 1: throw and let caller decide
    throw new Error(`Failed to enqueue auto-links job: ${err.message}`);
  }
}

/**
 * Check if a job with the given ID exists in the queue
 * Useful for checking idempotency before enqueueing
 * 
 * @param {string} conversationId - Conversation MongoDB ObjectId
 * @param {string} partDescription - Part description text
 * @returns {Promise<{ exists: boolean, status?: string }>}
 */
export async function checkJobExists(conversationId, partDescription) {
  if (!isQueueAvailable()) {
    return { exists: false };
  }

  try {
    const jobId = generateJobId(conversationId, partDescription);
    const queue = getAutoLinksQueue();
    const job = await queue.getJob(jobId);

    if (!job) {
      return { exists: false };
    }

    const state = await job.getState();

    return {
      exists: true,
      status: state,
    };
  } catch (err) {
    console.error('[ENQUEUE] Error checking job existence:', err.message);
    return { exists: false };
  }
}

/**
 * Get job status by conversation ID and part description
 * 
 * @param {string} conversationId - Conversation MongoDB ObjectId
 * @param {string} partDescription - Part description text
 * @returns {Promise<{ found: boolean, status?: string, progress?: any, failedReason?: string }>}
 */
export async function getJobStatus(conversationId, partDescription) {
  if (!isQueueAvailable()) {
    return { found: false };
  }

  try {
    const jobId = generateJobId(conversationId, partDescription);
    const queue = getAutoLinksQueue();
    const job = await queue.getJob(jobId);

    if (!job) {
      return { found: false };
    }

    const state = await job.getState();
    const progress = job.progress;
    const failedReason = job.failedReason;

    return {
      found: true,
      status: state,
      progress,
      failedReason,
    };
  } catch (err) {
    console.error('[ENQUEUE] Error getting job status:', err.message);
    return { found: false };
  }
}

/**
 * Remove a job from the queue (cancel it)
 * 
 * @param {string} conversationId - Conversation MongoDB ObjectId
 * @param {string} partDescription - Part description text
 * @returns {Promise<{ removed: boolean }>}
 */
export async function removeJob(conversationId, partDescription) {
  if (!isQueueAvailable()) {
    return { removed: false };
  }

  try {
    const jobId = generateJobId(conversationId, partDescription);
    const queue = getAutoLinksQueue();
    const job = await queue.getJob(jobId);

    if (!job) {
      return { removed: false };
    }

    await job.remove();
    console.log(`[ENQUEUE] 🗑️  Job removed: ${jobId}`);

    return { removed: true };
  } catch (err) {
    console.error('[ENQUEUE] Error removing job:', err.message);
    return { removed: false };
  }
}

