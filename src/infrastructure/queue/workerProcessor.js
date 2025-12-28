/**
 * Auto-Links Worker Processor
 * 
 * Phase 2: BullMQ job processor for async auto-links delivery
 * 
 * This module processes jobs from the auto-links queue:
 * 1. Validates job payload
 * 2. Checks idempotency (prevents duplicate sends)
 * 3. Executes n8n parts search (reuses existing sync logic)
 * 4. Formats results
 * 5. Sends message to user via outbound service
 * 6. Updates conversation with results
 * 7. Marks as processed (idempotency tracking)
 * 
 * Usage:
 *   import { processAutoLinksJob } from './workerProcessor.js';
 *   
 *   worker.process('auto-links-send', processAutoLinksJob);
 */

import { validateJobPayload } from './jobTypes.js';
import { executePreHandoff } from '../../services/preHandoff.service.js';
import { formatN8nResults, hasResults } from '../../utils/formatN8nResults.js';
import { getMessage } from '../../i18n/index.js';
import { sendAutoLinksMessage, checkAutoLinksSent, markAutoLinksSent } from '../../services/outbound.message.service.js';
import Conversation from '../../models/Conversation.js';
import User from '../../models/User.js';
import { publishEvent } from '../events/publisher.js';
import { createConversationUpdatedEvent } from '../events/eventTypes.js';

/**
 * Build automation status line for agent dashboard
 * (Reused from studio.conversation.service.js)
 */
function buildAutomationStatusLine(preHandoffResult) {
  const { status, results, errorCode } = preHandoffResult;
  
  switch (status) {
    case 'success_with_results':
      return `Automation: success_with_results (sent_to_user=YES, count=${results?.length || 0})`;
    case 'success_empty':
      return `Automation: success_empty (sent_to_user=NO)`;
    case 'failed':
      return `Automation: failed (${errorCode || 'UNKNOWN'}) (sent_to_user=NO)`;
    case 'disabled':
      return `Automation: disabled (sent_to_user=NO)`;
    default:
      return `Automation: unknown (${status}) (sent_to_user=NO)`;
  }
}

/**
 * Process auto-links job
 * 
 * @param {Object} job - BullMQ job object
 * @returns {Promise<{ success: boolean, result?: any, error?: string }>}
 */
export async function processAutoLinksJob(job) {
  const jobId = job.id;
  const payload = job.data;
  
  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`[WORKER] 🔄 Processing job: ${jobId}`);
  console.log(`[WORKER]    Attempt: ${job.attemptsMade + 1} of ${job.opts.attempts}`);
  console.log(`[WORKER]    User: ${payload.userPhone}`);
  console.log(`[WORKER]    Plate: ${payload.plate}`);
  console.log(`[WORKER]    Part: ${payload.partDescription}`);
  console.log('═══════════════════════════════════════════════════════════════');
  
  // Step 1: Validate payload
  console.log(`[WORKER] Step 1: Validating payload...`);
  const validation = validateJobPayload(payload);
  
  if (!validation.valid) {
    console.error(`[WORKER] ❌ Invalid payload:`, validation.errors);
    throw new Error(`Invalid job payload: ${validation.errors.join(', ')}`);
  }
  
  console.log(`[WORKER] ✅ Payload valid`);
  
  // Step 2: Check idempotency
  console.log(`[WORKER] Step 2: Checking idempotency...`);
  const idempotencyCheck = await checkAutoLinksSent(payload.conversationId);
  
  if (idempotencyCheck.sent) {
    console.log(`[WORKER] ⚠️  Auto-links already sent at ${idempotencyCheck.sentAt}`);
    console.log(`[WORKER] ⚠️  Previous job ID: ${idempotencyCheck.jobId}`);
    console.log(`[WORKER] ✅ Idempotency guard - marking job as completed (no-op)`);
    
    return {
      success: true,
      result: 'idempotent_skip',
      alreadySent: true,
      sentAt: idempotencyCheck.sentAt,
    };
  }
  
  console.log(`[WORKER] ✅ No previous send detected`);
  
  // Step 3: Load user (for language preference and metadata)
  console.log(`[WORKER] Step 3: Loading user...`);
  const user = await User.findById(payload.userId);
  
  if (!user) {
    throw new Error(`User not found: ${payload.userId}`);
  }
  
  console.log(`[WORKER] ✅ User loaded: ${user.phone}`);
  
  // Step 4: Execute n8n pre-handoff (reuse existing sync logic)
  console.log(`[WORKER] Step 4: Executing n8n pre-handoff...`);
  const startN8n = Date.now();
  
  const preHandoffResult = await executePreHandoff(
    user,
    payload.partDescription,
    jobId // Use job ID as request ID for tracing
  );
  
  const n8nDuration = Date.now() - startN8n;
  console.log(`[WORKER] ✅ Pre-handoff completed (${n8nDuration}ms)`);
  console.log(`[WORKER]    Status: ${preHandoffResult.status}`);
  console.log(`[WORKER]    Results count: ${preHandoffResult.results?.length || 0}`);
  
  // Step 5: Format message for user
  console.log(`[WORKER] Step 5: Formatting message...`);
  let messageText;
  
  if (preHandoffResult.customerNotified) {
    // NO_RESULTS scenario - send specific fallback message
    messageText = preHandoffResult.customerMessageText;
    console.log(`[WORKER]    Using fallback message (NO_RESULTS)`);
  } else if (hasResults(preHandoffResult.results)) {
    // n8n returned results with URLs - format them for WhatsApp
    const formattedResults = formatN8nResults(preHandoffResult.results, user.language || 'he');
    const ackMessage = getMessage(user.language || 'he', 'partReceivedNeutral', {});
    messageText = `${formattedResults}\n\n${ackMessage}`;
    console.log(`[WORKER]    Formatted ${preHandoffResult.results.length} results`);
  } else {
    // Disabled or other edge case - use neutral acknowledgment
    messageText = getMessage(user.language || 'he', 'partReceivedNeutral', {});
    console.log(`[WORKER]    Using neutral acknowledgment`);
  }
  
  console.log(`[WORKER] ✅ Message formatted (${messageText.length} chars)`);
  
  // Step 6: Send message to user
  console.log(`[WORKER] Step 6: Sending message to user...`);
  const sendStartTime = Date.now();
  
  const sendResult = await sendAutoLinksMessage({
    userPhone: payload.userPhone,
    messageText,
    conversationId: payload.conversationId,
    userId: payload.userId,
    jobId,
  });
  
  const sendDuration = Date.now() - sendStartTime;
  
  if (!sendResult.success) {
    console.error(`[WORKER] ❌ Failed to send message: ${sendResult.error}`);
    throw new Error(`Failed to send message: ${sendResult.error}`);
  }
  
  console.log(`[WORKER] ✅ Message sent successfully (${sendDuration}ms)`);
  console.log(`[WORKER]    Message ID: ${sendResult.messageId}`);
  console.log(`[WORKER]    Persisted Message ID: ${sendResult.persistedMessageId || 'N/A'}`);
  
  // Step 7: Update conversation with results
  console.log(`[WORKER] Step 7: Updating conversation...`);
  const automationStatusLine = buildAutomationStatusLine(preHandoffResult);
  
  try {
    await Conversation.findByIdAndUpdate(payload.conversationId, {
      preHandoff: {
        n8n: {
          status: preHandoffResult.status,
          results: preHandoffResult.results || [],
          errorCode: preHandoffResult.errorCode || null,
          errorMessage: preHandoffResult.errorMessage || null,
          meta: {
            requestId: jobId,
            durationMs: n8nDuration,
            attempts: job.attemptsMade + 1,
            timestamp: new Date(),
          },
        },
      },
      automation: {
        n8nStatus: preHandoffResult.status,
        autoResultsSent: hasResults(preHandoffResult.results),
        failure: preHandoffResult.status === 'failed',
        linksSentAt: new Date(),
        linksJobId: jobId,
      },
      agentSummary: automationStatusLine,
    });
    
    console.log(`[WORKER] ✅ Conversation updated`);
  } catch (err) {
    console.error(`[WORKER] ⚠️  Failed to update conversation:`, err.message);
    // Non-fatal: message was sent, just not persisted
  }
  
  // Step 8: Mark as sent (idempotency)
  console.log(`[WORKER] Step 8: Marking as sent (idempotency)...`);
  await markAutoLinksSent(payload.conversationId, jobId);
  console.log(`[WORKER] ✅ Marked as sent`);
  
  // Step 9: Publish domain event for agent dashboard (Phase 3: Redis Pub/Sub)
  console.log(`[WORKER] Step 9: Publishing domain event...`);
  try {
    const event = createConversationUpdatedEvent({
      conversationId: payload.conversationId,
      userId: payload.userId,
      jobId,
      preHandoffResult,
      messageId: sendResult.messageId,
      persistedMessageId: sendResult.persistedMessageId
    });
    
    const publishResult = await publishEvent(event);
    
    if (publishResult.success) {
      console.log(`[WORKER] ✅ Domain event published`);
      console.log(`[WORKER]    Subscribers notified: ${publishResult.subscriberCount}`);
    } else {
      console.error(`[WORKER] ⚠️  Failed to publish domain event: ${publishResult.error}`);
      // Non-fatal: message was sent, just dashboard may not update
    }
  } catch (err) {
    console.error(`[WORKER] ⚠️  Exception publishing domain event:`, err.message);
    // Non-fatal
  }
  
  // Success!
  const totalDuration = Date.now() - job.timestamp;
  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`[WORKER] ✅ Job completed successfully`);
  console.log(`[WORKER]    Job ID: ${jobId}`);
  console.log(`[WORKER]    Total duration: ${totalDuration}ms`);
  console.log(`[WORKER]    n8n duration: ${n8nDuration}ms`);
  console.log(`[WORKER]    Send duration: ${sendDuration}ms`);
  console.log(`[WORKER]    Results sent: ${hasResults(preHandoffResult.results)}`);
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('');
  
  return {
    success: true,
    result: {
      n8nStatus: preHandoffResult.status,
      resultsCount: preHandoffResult.results?.length || 0,
      messageSent: true,
      messageId: sendResult.messageId,
      persistedMessageId: sendResult.persistedMessageId,
      totalDurationMs: totalDuration,
    },
  };
}

