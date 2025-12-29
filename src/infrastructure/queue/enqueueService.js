/**
 * Auto-Links Enqueue Service
 * 
 * Phase 1: Single source of truth for request creation + idempotency
 * 
 * This service provides a clean interface for application code to enqueue
 * auto-links jobs without directly interacting with BullMQ.
 * 
 * Key responsibilities:
 * - Create AutoLinksRequest records in MongoDB
 * - Enforce idempotency (reuse existing requests when appropriate)
 * - Enqueue BullMQ jobs with deterministic IDs
 * - Handle errors and update request status accordingly
 * 
 * Usage:
 *   import { enqueueAutoLinksSend } from './infrastructure/queue/enqueueService.js';
 *   
 *   const result = await enqueueAutoLinksSend({
 *     userId: user._id.toString(),
 *     userPhone: user.phone,
 *     plate: '12345678',
 *     partDescription: 'bumper',
 *     vehicle: { manufacturer: 'Toyota', year: '2020' },
 *     language: 'he',
 *     webhookRequestId: 'req-abc123'
 *   });
 *   
 *   // result: { requestId, jobId, enqueued: true/false, existing: true/false }
 */

import config from '../../config/runtimeEnv.js';
import { getAutoLinksQueue, isQueueAvailable } from './autoLinksQueue.js';
import {
  JOB_TYPES,
  JOB_OPTIONS,
  createJobPayload,
  generateJobId,
  generateIdempotencyKey,
} from './jobTypes.js';
import AutoLinksRequest from '../../models/AutoLinksRequest.js';
import { shortId, generatePanelRequestId } from '../../utils/requestId.js';
import { EnqueueError, ENQUEUE_ERROR_CODES } from './EnqueueError.js';

/**
 * Enqueue auto-links send job
 * 
 * Phase 1 Final: Bounded retry with comprehensive job state handling
 * 
 * Behavior:
 * 1. Compute idempotencyKey from (userId + normalized partDescription)
 * 2. Check Mongo for existing ACTIVE (non-terminal) AutoLinksRequest
 * 3. If found: return existing requestId + jobId (no new job created)
 * 4. If not found: create new AutoLinksRequest with secure random requestId
 * 5. Attempt to enqueue BullMQ job with payload containing requestId
 * 6. If duplicate jobId:
 *    - Check BullMQ job state (completed/failed/active/delayed/waiting/waiting-children/unknown)
 *    - Stale (completed/failed): remove job + bounded retry (max 1 retry)
 *    - Active: find and return corresponding active AutoLinksRequest
 *    - Unknown: fail-safe (do not remove blindly)
 * 7. Return { requestId, jobId, enqueued: true/false, existing: true/false }
 * 
 * Invariants:
 * - At most ONE AutoLinksRequest created per enqueue attempt
 * - Orphan requests always cleaned up in duplicate scenarios
 * - No unbounded recursion (max 1 retry after stale job removal)
 * - Terminal → new request allowed immediately
 * 
 * @param {Object} params
 * @param {string} params.userId - User MongoDB ObjectId (hex string)
 * @param {string} params.userPhone - User's phone number
 * @param {string} params.plate - Vehicle license plate
 * @param {string} params.partDescription - Part description text
 * @param {Object} params.vehicle - Vehicle information
 * @param {string} [params.language] - User language ('he' or 'en')
 * @param {string} [params.webhookRequestId] - Original webhook request ID (optional)
 * @param {boolean} [params._isRetry] - Internal flag to prevent unbounded recursion
 * @returns {Promise<{ requestId: string, jobId: string, enqueued: boolean, existing: boolean }>}
 * @throws {EnqueueError} Structured error with requestId when available
 */
export async function enqueueAutoLinksSend(params) {
  const startTime = Date.now();
  const rid = params.webhookRequestId ? shortId(params.webhookRequestId) : shortId();

  console.log(`[ENQUEUE][rid:${rid}] 📋 Starting enqueue for user ${params.userId.slice(-8)}`);

  // Compute idempotencyKey early (needed for all paths)
  const idempotencyKey = generateIdempotencyKey(params.userId, params.partDescription);
  const jobId = generateJobId(params.userId, params.partDescription); // Same as idempotencyKey

  // Phase 1c: Queue MUST be available (async-only, no sync fallback)
  if (!isQueueAvailable()) {
    console.error(`[ENQUEUE][rid:${rid}] ❌ Queue unavailable - cannot enqueue`);
    
    // Create error request record for observability
    const requestId = generatePanelRequestId();
    
    try {
      await AutoLinksRequest.create({
        requestId,
        idempotencyKey,
        jobId,
        userId: params.userId,
        userPhone: params.userPhone,
        plate: params.plate,
        partDescription: params.partDescription,
        vehicle: {
          manufacturer: params.vehicle.manufacturer || '',
          year: params.vehicle.year || '',
          model: params.vehicle.model || null,
          color: params.vehicle.color || null,
          kinui_mishari: params.vehicle.kinui_mishari || null,
        },
        language: params.language || 'he',
        status: 'error',
        errorCode: ENQUEUE_ERROR_CODES.QUEUE_UNAVAILABLE,
        errorMessage: 'BullMQ queue is not available',
        webhookRequestId: params.webhookRequestId || null,
      });
      
      console.log(`[ENQUEUE][rid:${rid}] 📝 Error request created: ${requestId}`);
    } catch (err) {
      console.error(`[ENQUEUE][rid:${rid}] Failed to create error request record:`, err.message);
      // Continue to throw even if record creation fails
    }
    
    // Phase 1c: Structured error with requestId for panel tracking
    throw new EnqueueError(
      ENQUEUE_ERROR_CODES.QUEUE_UNAVAILABLE,
      'BullMQ queue is not available',
      { requestId, idempotencyKey, jobId }
    );
  }
  
  console.log(`[ENQUEUE][rid:${rid}] 🔑 IdempotencyKey: ${idempotencyKey}`);

  // Step 1: Check for existing ACTIVE request (fail-safe: throw if Mongo unavailable)
  let existingRequest;
  try {
    existingRequest = await AutoLinksRequest.findActiveByIdempotencyKey(idempotencyKey);
  } catch (err) {
    console.error(`[ENQUEUE][rid:${rid}] ❌ Mongo lookup failed:`, err.message);
    
    // Phase 1c: Fail-safe without requestId (Mongo unavailable before create)
    throw new EnqueueError(
      ENQUEUE_ERROR_CODES.MONGO_UNAVAILABLE,
      `Cannot check idempotency - ${err.message}`,
      { idempotencyKey, originalError: err }
    );
  }
  
  if (existingRequest) {
    const elapsedMs = Date.now() - startTime;
    console.log(`[ENQUEUE][rid:${rid}] ♻️  Reusing existing active request (${elapsedMs}ms)`);
    console.log(`[ENQUEUE][rid:${rid}]    RequestId: ${existingRequest.requestId}`);
    console.log(`[ENQUEUE][rid:${rid}]    Status: ${existingRequest.status}`);
    console.log(`[ENQUEUE][rid:${rid}]    Created: ${existingRequest.createdAt.toISOString()}`);
    
    return {
      requestId: existingRequest.requestId,
      jobId: existingRequest.jobId,
      enqueued: false,
      existing: true,
    };
  }

  // Step 2: No existing active request - create new one
  const requestId = generatePanelRequestId(); // Secure, random, URL-safe
  
  console.log(`[ENQUEUE][rid:${rid}] ✨ Creating new request`);
  console.log(`[ENQUEUE][rid:${rid}]    RequestId: ${requestId}`);
  console.log(`[ENQUEUE][rid:${rid}]    JobId: ${jobId}`);
  console.log(`[ENQUEUE][rid:${rid}]    Part: ${params.partDescription}`);

  let request;
  try {
    request = await AutoLinksRequest.create({
      requestId,
      idempotencyKey,
      jobId,
      userId: params.userId,
      userPhone: params.userPhone,
      plate: params.plate,
      partDescription: params.partDescription,
      vehicle: {
        manufacturer: params.vehicle.manufacturer || '',
        year: params.vehicle.year || '',
        model: params.vehicle.model || null,
        color: params.vehicle.color || null,
        kinui_mishari: params.vehicle.kinui_mishari || null,
      },
      language: params.language || 'he',
      status: 'queued',
      webhookRequestId: params.webhookRequestId || null,
    });
    
    console.log(`[ENQUEUE][rid:${rid}] ✅ AutoLinksRequest created in MongoDB`);
  } catch (err) {
    console.error(`[ENQUEUE][rid:${rid}] ❌ Failed to create AutoLinksRequest:`, err.message);
    
    // Phase 1c: No requestId available (creation failed)
    throw new EnqueueError(
      ENQUEUE_ERROR_CODES.MONGO_UNAVAILABLE,
      `Failed to create request record: ${err.message}`,
      { idempotencyKey, originalError: err }
    );
  }

  // Step 3: Validate and create job payload
  let payload;
  try {
    payload = createJobPayload({
      requestId,
      userId: params.userId,
      userPhone: params.userPhone,
      plate: params.plate,
      partDescription: params.partDescription,
      vehicle: params.vehicle,
      language: params.language,
      webhookRequestId: params.webhookRequestId,
    });
  } catch (err) {
    console.error(`[ENQUEUE][rid:${rid}] ❌ Invalid job payload:`, err.message);
    
    // Update request with validation error
    request.setError(ENQUEUE_ERROR_CODES.VALIDATION_ERROR, err.message);
    await request.save();
    
    // Phase 1c: Throw with requestId for panel tracking
    throw new EnqueueError(
      ENQUEUE_ERROR_CODES.VALIDATION_ERROR,
      `Payload validation failed: ${err.message}`,
      { requestId, idempotencyKey, jobId, originalError: err }
    );
  }

  // Step 4: Enqueue BullMQ job (Phase 1c: corrected duplicate handling)
  try {
    const queue = getAutoLinksQueue();

    const job = await queue.add(
      JOB_TYPES.AUTO_LINKS_SEND,
      payload,
      {
        jobId, // Deterministic ID for queue-level idempotency
        attempts: JOB_OPTIONS.attempts,
        backoff: JOB_OPTIONS.backoff,
        removeOnComplete: JOB_OPTIONS.removeOnComplete,
        removeOnFail: JOB_OPTIONS.removeOnFail,
      }
    );

    const elapsedMs = Date.now() - startTime;

    console.log(`[ENQUEUE][rid:${rid}] ✅ Job enqueued successfully (${elapsedMs}ms)`);
    console.log(`[ENQUEUE][rid:${rid}]    BullMQ Job ID: ${job.id}`);
    console.log(`[ENQUEUE][rid:${rid}]    Status: ${await job.getState()}`);

    return {
      requestId,
      jobId: job.id,
      enqueued: true,
      existing: false,
    };
  } catch (err) {
    console.error(`[ENQUEUE][rid:${rid}] ⚠️  Failed to enqueue job:`, err.message);
    
    // Phase 1 Final: Check if this is a duplicate job ID error
    if (err.message && (err.message.includes('duplicate') || err.message.includes('already exists'))) {
      console.log(`[ENQUEUE][rid:${rid}] 🔄 Duplicate job ID detected`);
      
      // PHASE 1 FINAL: Job-state-aware duplicate handling with bounded retry
      const handleResult = await handleDuplicateJobId({
        rid,
        request,
        requestId,
        idempotencyKey,
        jobId,
        params,
        originalError: err,
      });
      
      return handleResult;
    }
    
    // Generic enqueue error (not duplicate)
    console.error(`[ENQUEUE][rid:${rid}] ❌ Generic enqueue failure`);
    
    request.setError(ENQUEUE_ERROR_CODES.ENQUEUE_ERROR, err.message);
    await request.save();
    
    // Phase 1c: Throw with requestId
    throw new EnqueueError(
      ENQUEUE_ERROR_CODES.ENQUEUE_ERROR,
      `Failed to enqueue job: ${err.message}`,
      { requestId, idempotencyKey, jobId, originalError: err }
    );
  }
}

/**
 * Handle duplicate jobId scenario with job-state awareness and bounded retry
 * 
 * Phase 1 Final: Comprehensive state handling
 * - Active states (waiting, active, delayed, waiting-children): Find and return active request
 * - Stale states (completed, failed): Remove job, bounded retry (max 1)
 * - Unknown state: Fail-safe (do not remove blindly)
 * 
 * Invariants:
 * - Always cleans up orphan request before returning/retrying
 * - Never creates more than one request per enqueue attempt
 * - Maximum 1 retry after stale job removal
 * 
 * @private
 */
async function handleDuplicateJobId({
  rid,
  request,
  requestId,
  idempotencyKey,
  jobId,
  params,
  originalError,
}) {
  const isRetry = params._isRetry === true;
  
  try {
    const queue = getAutoLinksQueue();
    const existingJob = await queue.getJob(jobId);
    
    if (!existingJob) {
      // Job doesn't exist in BullMQ (race condition - job removed between duplicate check)
      console.log(`[ENQUEUE][rid:${rid}] 👻 Duplicate error but job not found`);
      
      // Check if active request exists
      const activeReq = await AutoLinksRequest.findActiveByIdempotencyKey(idempotencyKey);
      
      if (activeReq) {
        console.log(`[ENQUEUE][rid:${rid}] ♻️  Active request found - reusing`);
        
        // Clean up orphan request
        await AutoLinksRequest.deleteOne({ _id: request._id });
        console.log(`[ENQUEUE][rid:${rid}] 🧹 Cleaned up orphan request`);
        
        return {
          requestId: activeReq.requestId,
          jobId: activeReq.jobId,
          enqueued: false,
          existing: true,
        };
      }
      
      // No job, no active request
      if (isRetry) {
        // Already retried once - escalate
        console.error(`[ENQUEUE][rid:${rid}] ❌ Duplicate on retry, but no job/request found`);
        
        request.setError(
          ENQUEUE_ERROR_CODES.DUPLICATE_INCONSISTENCY,
          'Duplicate jobId persists after retry with no job or request found'
        );
        await request.save();
        
        throw new EnqueueError(
          ENQUEUE_ERROR_CODES.DUPLICATE_INCONSISTENCY,
          'Duplicate jobId persists after bounded retry',
          { requestId, idempotencyKey, jobId, originalError }
        );
      }
      
      // First attempt - delete orphan and retry
      console.log(`[ENQUEUE][rid:${rid}] 🔁 Bounded retry (race condition)`);
      await AutoLinksRequest.deleteOne({ _id: request._id });
      
      return await enqueueAutoLinksSend({ ...params, _isRetry: true });
    }
    
    // Job exists - check its state
    const jobState = await existingJob.getState();
    console.log(`[ENQUEUE][rid:${rid}]    Existing job state: "${jobState}"`);
    
    // Classify job state
    const ACTIVE_STATES = ['waiting', 'active', 'delayed', 'waiting-children'];
    const STALE_STATES = ['completed', 'failed'];
    
    const isJobActive = ACTIVE_STATES.includes(jobState);
    const isJobStale = STALE_STATES.includes(jobState);
    
    if (isJobActive) {
      // Active job - must have corresponding active request
      console.log(`[ENQUEUE][rid:${rid}]    Job is ACTIVE - finding request`);
      
      const activeReq = await AutoLinksRequest.findActiveByIdempotencyKey(idempotencyKey);
      
      if (activeReq) {
        console.log(`[ENQUEUE][rid:${rid}] ♻️  Active job + active request - reusing`);
        console.log(`[ENQUEUE][rid:${rid}]    RequestId: ${activeReq.requestId}`);
        console.log(`[ENQUEUE][rid:${rid}]    Status: ${activeReq.status}`);
        
        // Clean up orphan request
        await AutoLinksRequest.deleteOne({ _id: request._id });
        console.log(`[ENQUEUE][rid:${rid}] 🧹 Cleaned up orphan request`);
        
        return {
          requestId: activeReq.requestId,
          jobId: activeReq.jobId,
          enqueued: false,
          existing: true,
        };
      } else {
        // TRUE INCONSISTENCY: Active job but no active request
        console.error(`[ENQUEUE][rid:${rid}] ❌ TRUE INCONSISTENCY`);
        console.error(`[ENQUEUE][rid:${rid}]    Active job (${jobState}) but no active request in MongoDB`);
        
        // Check for terminal request (logging only)
        const terminalReq = await AutoLinksRequest.findByIdempotencyKey(idempotencyKey);
        if (terminalReq) {
          console.error(`[ENQUEUE][rid:${rid}]    Terminal request found: status="${terminalReq.status}"`);
          console.error(`[ENQUEUE][rid:${rid}]    Worker may have failed to update job state`);
        }
        
        // Update orphan with error
        request.setError(
          ENQUEUE_ERROR_CODES.DUPLICATE_INCONSISTENCY,
          `Active BullMQ job (${jobState}) but no active AutoLinksRequest`
        );
        await request.save();
        
        throw new EnqueueError(
          ENQUEUE_ERROR_CODES.DUPLICATE_INCONSISTENCY,
          `Data inconsistency: Active job in BullMQ (${jobState}) but no active request in MongoDB`,
          { requestId, idempotencyKey, jobId, originalError }
        );
      }
    } else if (isJobStale) {
      // Stale job (completed/failed) - expected after terminal state
      console.log(`[ENQUEUE][rid:${rid}]    Job is STALE (${jobState}) - removing`);
      
      // Remove the stale job
      try {
        await existingJob.remove();
        console.log(`[ENQUEUE][rid:${rid}] 🧹 Removed stale job`);
      } catch (removeErr) {
        console.warn(`[ENQUEUE][rid:${rid}] ⚠️  Could not remove stale job:`, removeErr.message);
        // Continue - job will expire via removeOnFail/removeOnComplete policy
      }
      
      // Bounded retry (max 1)
      if (isRetry) {
        // Already retried - escalate
        console.error(`[ENQUEUE][rid:${rid}] ❌ Stale job still blocking after retry`);
        
        request.setError(
          ENQUEUE_ERROR_CODES.ENQUEUE_ERROR,
          `Stale job (${jobState}) still blocking after removal attempt`
        );
        await request.save();
        
        throw new EnqueueError(
          ENQUEUE_ERROR_CODES.ENQUEUE_ERROR,
          `Stale job persists after bounded retry: ${jobState}`,
          { requestId, idempotencyKey, jobId, originalError }
        );
      }
      
      // First attempt - delete orphan and retry
      console.log(`[ENQUEUE][rid:${rid}] 🔁 Bounded retry after stale job removal`);
      await AutoLinksRequest.deleteOne({ _id: request._id });
      
      return await enqueueAutoLinksSend({ ...params, _isRetry: true });
    } else {
      // Unknown/unexpected state - fail-safe (do not remove blindly)
      console.error(`[ENQUEUE][rid:${rid}] ❌ Unknown job state: "${jobState}"`);
      console.error(`[ENQUEUE][rid:${rid}]    Refusing to remove job with unknown state (fail-safe)`);
      
      // Check if active request exists (might be valid scenario)
      const activeReq = await AutoLinksRequest.findActiveByIdempotencyKey(idempotencyKey);
      
      if (activeReq) {
        console.warn(`[ENQUEUE][rid:${rid}] ⚠️  Active request exists with unknown job state - reusing`);
        
        await AutoLinksRequest.deleteOne({ _id: request._id });
        
        return {
          requestId: activeReq.requestId,
          jobId: activeReq.jobId,
          enqueued: false,
          existing: true,
        };
      }
      
      // No active request + unknown job state = fail
      request.setError(
        ENQUEUE_ERROR_CODES.ENQUEUE_ERROR,
        `Job in unknown state "${jobState}" blocking jobId`
      );
      await request.save();
      
      throw new EnqueueError(
        ENQUEUE_ERROR_CODES.ENQUEUE_ERROR,
        `Cannot enqueue: job in unknown state "${jobState}"`,
        { requestId, idempotencyKey, jobId, originalError }
      );
    }
  } catch (lookupErr) {
    console.error(`[ENQUEUE][rid:${rid}] ❌ Failed during duplicate handling:`, lookupErr.message);
    
    // If already an EnqueueError, re-throw
    if (lookupErr instanceof EnqueueError) {
      throw lookupErr;
    }
    
    // Generic lookup failure
    request.setError(ENQUEUE_ERROR_CODES.ENQUEUE_ERROR, `Duplicate resolution failed: ${lookupErr.message}`);
    await request.save();
    
    throw new EnqueueError(
      ENQUEUE_ERROR_CODES.ENQUEUE_ERROR,
      `Failed to resolve duplicate job: ${lookupErr.message}`,
      { requestId, idempotencyKey, jobId, originalError: lookupErr }
    );
  }
}

/**
 * @deprecated Use AutoLinksRequest.findActiveByIdempotencyKey() directly
 * Check if a job with the given ID exists in the queue
 * 
 * @param {string} userId - User MongoDB ObjectId
 * @param {string} partDescription - Part description text
 * @returns {Promise<{ exists: boolean, status?: string }>}
 */
export async function checkJobExists(userId, partDescription) {
  if (!isQueueAvailable()) {
    return { exists: false };
  }

  try {
    const jobId = generateJobId(userId, partDescription);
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
 * @deprecated Use AutoLinksRequest.findByRequestId() for request status
 * Get job status by user ID and part description
 * 
 * @param {string} userId - User MongoDB ObjectId
 * @param {string} partDescription - Part description text
 * @returns {Promise<{ found: boolean, status?: string, progress?: any, failedReason?: string }>}
 */
export async function getJobStatus(userId, partDescription) {
  if (!isQueueAvailable()) {
    return { found: false };
  }

  try {
    const jobId = generateJobId(userId, partDescription);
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
 * @deprecated Use AutoLinksRequest for request management
 * Remove a job from the queue (cancel it)
 * 
 * @param {string} userId - User MongoDB ObjectId
 * @param {string} partDescription - Part description text
 * @returns {Promise<{ removed: boolean }>}
 */
export async function removeJob(userId, partDescription) {
  if (!isQueueAvailable()) {
    return { removed: false };
  }

  try {
    const jobId = generateJobId(userId, partDescription);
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

