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

export async function enqueueAutoLinksSend(params) {
  const startTime = Date.now();
  const rid = params.webhookRequestId ? shortId(params.webhookRequestId) : shortId();

  console.log(`[ENQUEUE][rid:${rid}] 📋 Starting enqueue for user ${params.userId.slice(-8)}`);

  const idempotencyKey = generateIdempotencyKey(params.userId, params.partDescription);
  const jobId = generateJobId(params.userId, params.partDescription);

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
    }
    
    throw new EnqueueError(
      ENQUEUE_ERROR_CODES.QUEUE_UNAVAILABLE,
      'BullMQ queue is not available',
      { requestId, idempotencyKey, jobId }
    );
  }
  
  console.log(`[ENQUEUE][rid:${rid}] 🔑 IdempotencyKey: ${idempotencyKey}`);

  let existingRequest;
  try {
    existingRequest = await AutoLinksRequest.findActiveByIdempotencyKey(idempotencyKey);
  } catch (err) {
    console.error(`[ENQUEUE][rid:${rid}] ❌ Mongo lookup failed:`, err.message);
    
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

  const requestId = generatePanelRequestId();
  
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
    
    throw new EnqueueError(
      ENQUEUE_ERROR_CODES.MONGO_UNAVAILABLE,
      `Failed to create request record: ${err.message}`,
      { idempotencyKey, originalError: err }
    );
  }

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
    
    request.setError(ENQUEUE_ERROR_CODES.VALIDATION_ERROR, err.message);
    await request.save();
    
    throw new EnqueueError(
      ENQUEUE_ERROR_CODES.VALIDATION_ERROR,
      `Payload validation failed: ${err.message}`,
      { requestId, idempotencyKey, jobId, originalError: err }
    );
  }

  try {
    const queue = getAutoLinksQueue();

    const job = await queue.add(
      JOB_TYPES.AUTO_LINKS_SEND,
      payload,
      {
        jobId,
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
    
    if (err.message && (err.message.includes('duplicate') || err.message.includes('already exists'))) {
      console.log(`[ENQUEUE][rid:${rid}] 🔄 Duplicate job ID detected`);
      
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
    
    console.error(`[ENQUEUE][rid:${rid}] ❌ Generic enqueue failure`);
    
    request.setError(ENQUEUE_ERROR_CODES.ENQUEUE_ERROR, err.message);
    await request.save();
    
    throw new EnqueueError(
      ENQUEUE_ERROR_CODES.ENQUEUE_ERROR,
      `Failed to enqueue job: ${err.message}`,
      { requestId, idempotencyKey, jobId, originalError: err }
    );
  }
}

// Bounded retry (max 1) after stale job removal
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
      console.log(`[ENQUEUE][rid:${rid}] 👻 Duplicate error but job not found`);
      
      // Check if active request exists
      const activeReq = await AutoLinksRequest.findActiveByIdempotencyKey(idempotencyKey);
      
      if (activeReq) {
        console.log(`[ENQUEUE][rid:${rid}] ♻️  Active request found - reusing`);
        
        await AutoLinksRequest.deleteOne({ _id: request._id });
        console.log(`[ENQUEUE][rid:${rid}] 🧹 Cleaned up orphan request`);
        
        return {
          requestId: activeReq.requestId,
          jobId: activeReq.jobId,
          enqueued: false,
          existing: true,
        };
      }
      
      if (isRetry) {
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
      
      console.log(`[ENQUEUE][rid:${rid}] 🔁 Bounded retry (race condition)`);
      await AutoLinksRequest.deleteOne({ _id: request._id });
      
      return await enqueueAutoLinksSend({ ...params, _isRetry: true });
    }
    
    const jobState = await existingJob.getState();
    console.log(`[ENQUEUE][rid:${rid}]    Existing job state: "${jobState}"`);
    
    const ACTIVE_STATES = ['waiting', 'active', 'delayed', 'waiting-children'];
    const STALE_STATES = ['completed', 'failed'];
    
    const isJobActive = ACTIVE_STATES.includes(jobState);
    const isJobStale = STALE_STATES.includes(jobState);
    
    if (isJobActive) {
      console.log(`[ENQUEUE][rid:${rid}]    Job is ACTIVE - finding request`);
      
      const activeReq = await AutoLinksRequest.findActiveByIdempotencyKey(idempotencyKey);
      
      if (activeReq) {
        console.log(`[ENQUEUE][rid:${rid}] ♻️  Active job + active request - reusing`);
        console.log(`[ENQUEUE][rid:${rid}]    RequestId: ${activeReq.requestId}`);
        console.log(`[ENQUEUE][rid:${rid}]    Status: ${activeReq.status}`);
        
        await AutoLinksRequest.deleteOne({ _id: request._id });
        console.log(`[ENQUEUE][rid:${rid}] 🧹 Cleaned up orphan request`);
        
        return {
          requestId: activeReq.requestId,
          jobId: activeReq.jobId,
          enqueued: false,
          existing: true,
        };
      } else {
        console.error(`[ENQUEUE][rid:${rid}] ❌ TRUE INCONSISTENCY`);
        console.error(`[ENQUEUE][rid:${rid}]    Active job (${jobState}) but no active request in MongoDB`);
        
        const terminalReq = await AutoLinksRequest.findByIdempotencyKey(idempotencyKey);
        if (terminalReq) {
          console.error(`[ENQUEUE][rid:${rid}]    Terminal request found: status="${terminalReq.status}"`);
          console.error(`[ENQUEUE][rid:${rid}]    Worker may have failed to update job state`);
        }
        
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
      console.log(`[ENQUEUE][rid:${rid}]    Job is STALE (${jobState}) - removing`);
      
      try {
        await existingJob.remove();
        console.log(`[ENQUEUE][rid:${rid}] 🧹 Removed stale job`);
      } catch (removeErr) {
        console.warn(`[ENQUEUE][rid:${rid}] ⚠️  Could not remove stale job:`, removeErr.message);
      }
      
      if (isRetry) {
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
      
      console.log(`[ENQUEUE][rid:${rid}] 🔁 Bounded retry after stale job removal`);
      await AutoLinksRequest.deleteOne({ _id: request._id });
      
      return await enqueueAutoLinksSend({ ...params, _isRetry: true });
    } else {
      console.error(`[ENQUEUE][rid:${rid}] ❌ Unknown job state: "${jobState}"`);
      console.error(`[ENQUEUE][rid:${rid}]    Refusing to remove job with unknown state (fail-safe)`);
      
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
    
    if (lookupErr instanceof EnqueueError) {
      throw lookupErr;
    }
    
    request.setError(ENQUEUE_ERROR_CODES.ENQUEUE_ERROR, `Duplicate resolution failed: ${lookupErr.message}`);
    await request.save();
    
    throw new EnqueueError(
      ENQUEUE_ERROR_CODES.ENQUEUE_ERROR,
      `Failed to resolve duplicate job: ${lookupErr.message}`,
      { requestId, idempotencyKey, jobId, originalError: lookupErr }
    );
  }
}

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

