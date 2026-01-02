/**
 * Auto-Links Worker Processor (Phase 3)
 * 
 * Phase 3: Worker-owned conversation creation + message delivery
 * 
 * This module processes jobs from the auto-links queue:
 * 1. Validates job payload (no conversationId dependency - Phase 3)
 * 2. Loads AutoLinksRequest and transitions state (queued → processing)
 * 3. Checks idempotency using AutoLinksRequest
 * 4. Executes n8n parts search
 * 5. Formats results
 * 6. Sends message to user via outbound service
 * 7. Creates handoff conversation AFTER successful send (Phase 3)
 * 8. Updates AutoLinksRequest with final status (links_found/no_links/error)
 * 9. Emits Socket.IO events for agent dashboard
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
import { sendAutoLinksMessage } from '../../services/outbound.message.service.js';
import { createHandoffConversation } from '../../services/human.handoff.service.js';
import AutoLinksRequest from '../../models/AutoLinksRequest.js';
import User from '../../models/User.js';
import Conversation from '../../models/Conversation.js';
import ConversationMessage from '../../models/ConversationMessage.js';
import { emitConversationNew, emitConversationUpdated } from '../../services/socket.service.js';

/**
 * Build automation status line for agent dashboard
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
 * Process auto-links job (Phase 3)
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
  console.log(`[WORKER]    RequestId: ${payload.requestId}`);
  console.log(`[WORKER]    User: ${payload.userPhone}`);
  console.log(`[WORKER]    Plate: ${payload.plate}`);
  console.log(`[WORKER]    Part: ${payload.partDescription}`);
  console.log('═══════════════════════════════════════════════════════════════');
  
  // Step 1: Validate payload (Phase 3: no conversationId required)
  console.log(`[WORKER] Step 1: Validating payload...`);
  const validation = validateJobPayload(payload);
  
  if (!validation.valid) {
    console.error(`[WORKER] ❌ Invalid payload:`, validation.errors);
    throw new Error(`Invalid job payload: ${validation.errors.join(', ')}`);
  }
  
  console.log(`[WORKER] ✅ Payload valid`);
  
  // Step 2: Load AutoLinksRequest (Phase 3: single source of truth)
  console.log(`[WORKER] Step 2: Loading AutoLinksRequest...`);
  const request = await AutoLinksRequest.findOne({ requestId: payload.requestId });
  
  if (!request) {
    throw new Error(`AutoLinksRequest not found for requestId: ${payload.requestId}`);
  }
  
  console.log(`[WORKER] ✅ AutoLinksRequest loaded`);
  console.log(`[WORKER]    Status: ${request.status}`);
  console.log(`[WORKER]    Created: ${request.enqueuedAt.toISOString()}`);
  
  // Step 3: Check idempotency using AutoLinksRequest status
  console.log(`[WORKER] Step 3: Checking idempotency...`);
  
  if (request.isTerminal()) {
    console.log(`[WORKER] ⚠️  Request already completed (status: ${request.status})`);
    console.log(`[WORKER] ⚠️  Completed at: ${request.completedAt?.toISOString()}`);
    console.log(`[WORKER] ✅ Idempotency guard - marking job as completed (no-op)`);
    
    return {
      success: true,
      result: 'idempotent_skip',
      alreadyCompleted: true,
      status: request.status,
      completedAt: request.completedAt,
    };
  }
  
  console.log(`[WORKER] ✅ Request is active - proceeding with processing`);
  
  // Step 4: Transition to processing state
  console.log(`[WORKER] Step 4: Transitioning to 'processing' state...`);
  request.setProcessing();
  await request.save();
  console.log(`[WORKER] ✅ Status: ${request.status}, Attempts: ${request.attempts}`);
  
  // Step 5: Load user (for language preference and metadata)
  console.log(`[WORKER] Step 5: Loading user...`);
  const user = await User.findById(payload.userId);
  
  if (!user) {
    // Fatal: cannot proceed without user
    request.setError('USER_NOT_FOUND', `User not found: ${payload.userId}`);
    await request.save();
    throw new Error(`User not found: ${payload.userId}`);
  }
  
  console.log(`[WORKER] ✅ User loaded: ${user.phone}`);
  
  let preHandoffResult = null;
  let n8nDuration = 0;
  let messageText = null;
  let sendResult = null;
  let sendDuration = 0;
  let conversation = null;
  
  try {
    // Step 6: Execute n8n pre-handoff (Phase 3 Final: n8n failure is NOT fatal)
    console.log(`[WORKER] Step 6: Executing n8n pre-handoff...`);
    const startN8n = Date.now();
    
    try {
      preHandoffResult = await executePreHandoff(
        user,
        payload.partDescription,
        payload.webhookRequestId || jobId // Use webhook requestId for correlation
      );
      
      n8nDuration = Date.now() - startN8n;
      console.log(`[WORKER] ✅ Pre-handoff completed (${n8nDuration}ms)`);
      console.log(`[WORKER]    Status: ${preHandoffResult.status}`);
      console.log(`[WORKER]    Results count: ${preHandoffResult.results?.length || 0}`);
      
    } catch (n8nError) {
      // Phase 3 Final: Convert n8n failure to structured result (non-fatal)
      n8nDuration = Date.now() - startN8n;
      console.error(`[WORKER] ❌ n8n execution failed: ${n8nError.message}`);
      console.log(`[WORKER] ⚠️  Converting to controlled failure result (will still send message + create conversation)`);
      
      preHandoffResult = {
        status: 'failed',
        results: [],
        errorCode: n8nError.code || 'N8N_ERROR',
        errorMessage: n8nError.message || 'N8N execution failed',
        customerNotified: false,
      };
      
      console.log(`[WORKER] ✅ n8n failure handled (${n8nDuration}ms)`);
      console.log(`[WORKER]    Structured result: status=failed, errorCode=${preHandoffResult.errorCode}`);
    }
    
    // Step 7: Format message for user (no panel/tracking URLs)
    console.log(`[WORKER] Step 7: Formatting message...`);
    
    if (preHandoffResult.status === 'failed') {
      // n8n failed - send "agent will help" message
      const humanWillSearchMessage = getMessage(user.language || 'he', 'humanWillSearch', {});
      messageText = humanWillSearchMessage;
      console.log(`[WORKER]    Using n8n failure message (agent will search)`);
      
    } else if (preHandoffResult.customerNotified) {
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
      // No links (0 results) - send "no links yet, agent will review" message
      const humanWillSearchMessage = getMessage(user.language || 'he', 'humanWillSearch', {});
      messageText = humanWillSearchMessage;
      console.log(`[WORKER]    Using no-links message (agent will search)`);
    }
    
    console.log(`[WORKER] ✅ Message formatted (${messageText.length} chars)`);
    
    // CRITICAL SAFETY VALIDATION: Never send panel/tracking URLs to customers
    if (messageText.toLowerCase().includes('localhost') || 
        messageText.includes('127.0.0.1') ||
        messageText.includes('0.0.0.0') ||
        messageText.match(/192\.168\.\d+\.\d+/) ||
        messageText.match(/10\.\d+\.\d+\.\d+/) ||
        messageText.match(/\/requests\/req-/)) {
      console.error(`[WORKER] ❌ CRITICAL: Message contains unsafe/panel URL!`);
      console.error(`[WORKER]    RequestId: ${request.requestId}`);
      console.error(`[WORKER]    Message preview: ${messageText.substring(0, 200)}`);
      throw new Error('SAFETY VIOLATION: Message contains localhost/private IP URL');
    }
    
    // Step 8: Send message to user (Phase 3: NO conversationId yet)
    console.log(`[WORKER] Step 8: Sending message to user...`);
    const sendStartTime = Date.now();
    
    sendResult = await sendAutoLinksMessage({
      userPhone: payload.userPhone,
      messageText,
      conversationId: null, // Phase 3: Not created yet
      userId: payload.userId,
      jobId,
      requestId: request.requestId, // For correlation
    });
    
    sendDuration = Date.now() - sendStartTime;
    
    if (!sendResult.success) {
      console.error(`[WORKER] ❌ Failed to send message: ${sendResult.error}`);
      
      // Update request with error
      request.setError('SEND_FAILED', sendResult.error, {
        n8nDurationMs: n8nDuration,
      });
      await request.save();
      
      throw new Error(`Failed to send message: ${sendResult.error}`);
    }
    
    console.log(`[WORKER] ✅ Message sent successfully (${sendDuration}ms)`);
    console.log(`[WORKER]    Message ID: ${sendResult.messageId}`);
    
    // Step 9: Create handoff conversation AFTER successful send (Phase 3)
    console.log(`[WORKER] Step 9: Creating handoff conversation...`);
    
    const handoffResult = await createHandoffConversation(
      user,
      payload.partDescription,
      buildAutomationStatusLine(preHandoffResult),
      payload.webhookRequestId || jobId
    );
    
    conversation = handoffResult.conversation;
    
    console.log(`[WORKER] ✅ Conversation created: ${conversation._id}`);
    console.log(`[WORKER]    Status: ${conversation.status}`);
    console.log(`[WORKER]    WorkflowStatus: ${conversation.workflowStatus}`);
    
    // Step 10: Update conversation with pre-handoff results
    console.log(`[WORKER] Step 10: Updating conversation with results...`);
    
    conversation.preHandoff = {
      n8n: {
        status: preHandoffResult.status,
        results: preHandoffResult.results || [],
        errorCode: preHandoffResult.errorCode || null,
        errorMessage: preHandoffResult.errorMessage || null,
        meta: {
          requestId: request.requestId,
          jobId,
          durationMs: n8nDuration,
          attempts: request.attempts,
          timestamp: new Date(),
        },
      },
    };
    
    conversation.automation = {
      n8nStatus: preHandoffResult.status,
      autoResultsSent: hasResults(preHandoffResult.results),
      failure: preHandoffResult.status === 'failed',
      linksSentAt: new Date(),
      linksJobId: jobId,
    };
    
    conversation.agentSummary = buildAutomationStatusLine(preHandoffResult);
    
    await conversation.save();
    
    console.log(`[WORKER] ✅ Conversation updated with results`);
    
    // Step 11: Create outbound message record (for agent dashboard)
    console.log(`[WORKER] Step 11: Creating outbound message record...`);
    
    const outboundMessage = await ConversationMessage.create({
      conversationId: conversation._id,
      direction: 'outbound',
      text: messageText,
      userId: user._id,
      source: 'worker',  // Schema allows: 'agent' | 'worker' | 'system'
      providerMessageId: sendResult.messageId,
      metadata: {
        origin: 'auto_links',
        jobId,
        requestId: request.requestId,
        n8nStatus: preHandoffResult.status,
        resultsCount: preHandoffResult.results?.length || 0,
      },
    });
    
    console.log(`[WORKER] ✅ Outbound message created: ${outboundMessage._id}`);
    
    // Update conversation with outbound message
    conversation.lastMessageAt = new Date();
    conversation.lastMessagePreview = messageText.substring(0, 100);
    conversation.lastMessageDirection = 'outbound';
    await conversation.save();
    
    // Step 12: Update AutoLinksRequest with final status (Phase 3 Final: distinguish failed/no_links/success)
    console.log(`[WORKER] Step 12: Updating AutoLinksRequest with final status...`);
    
    const metadata = {
      n8nDurationMs: n8nDuration,
      sendDurationMs: sendDuration,
      conversationId: conversation._id,
      providerMessageId: sendResult.messageId,
    };
    
    if (preHandoffResult.status === 'failed') {
      // Phase 3 Final: n8n failed - set error status but include conversationId (message was sent)
      request.setError(
        preHandoffResult.errorCode || 'N8N_FAILED',
        preHandoffResult.errorMessage || 'N8N execution failed',
        metadata
      );
      console.log(`[WORKER]    Status: error (n8n failed, but message sent + conversation created)`);
      
    } else if (hasResults(preHandoffResult.results)) {
      // Success with links
      request.setLinksFound(preHandoffResult.results, metadata);
      console.log(`[WORKER]    Status: links_found (${preHandoffResult.results.length} results)`);
      
    } else {
      // Success but no links (0 results)
      request.setNoLinks(metadata);
      console.log(`[WORKER]    Status: no_links (message sent + conversation created)`);
    }
    
    await request.save();
    
    console.log(`[WORKER] ✅ AutoLinksRequest updated: ${request.status}`);
    
    // Step 13: Emit Socket.IO events (Phase 3)
    console.log(`[WORKER] Step 13: Emitting Socket.IO events...`);
    
    try {
      // Emit conversation update (already populated by createHandoffConversation)
      const populatedConv = await Conversation.findById(conversation._id)
        .populate('userId', 'phone language')
        .populate('assignedAgent', '_id name email role')
        .lean();
      
      emitConversationUpdated(populatedConv, jobId);
      
      console.log(`[WORKER] ✅ Socket.IO events emitted`);
    } catch (err) {
      console.error(`[WORKER] ⚠️  Failed to emit Socket.IO events: ${err.message}`);
      // Non-fatal: conversation created, just dashboard may not update immediately
    }
    
    // Success!
    const totalDuration = Date.now() - job.timestamp;
    console.log('');
    console.log('═══════════════════════════════════════════════════════════════');
    console.log(`[WORKER] ✅ Job completed successfully`);
    console.log(`[WORKER]    Job ID: ${jobId}`);
    console.log(`[WORKER]    Request ID: ${request.requestId}`);
    console.log(`[WORKER]    Conversation ID: ${conversation._id}`);
    console.log(`[WORKER]    Final status: ${request.status}`);
    console.log(`[WORKER]    Total duration: ${totalDuration}ms`);
    console.log(`[WORKER]    n8n duration: ${n8nDuration}ms`);
    console.log(`[WORKER]    Send duration: ${sendDuration}ms`);
    console.log(`[WORKER]    Results sent: ${hasResults(preHandoffResult.results)}`);
    console.log('═══════════════════════════════════════════════════════════════');
    console.log('');
    
    return {
      success: true,
      result: {
        requestId: request.requestId,
        conversationId: conversation._id.toString(),
        n8nStatus: preHandoffResult.status,
        resultsCount: preHandoffResult.results?.length || 0,
        messageSent: true,
        messageId: sendResult.messageId,
        totalDurationMs: totalDuration,
      },
    };
    
  } catch (error) {
    // Handle errors and update AutoLinksRequest
    console.error(`[WORKER] ❌ Error during processing:`, error);
    
    // If we have a conversation but failed to finalize, still try to create it
    // for agent visibility (even though worker failed)
    if (!conversation && user) {
      try {
        console.log(`[WORKER] ⚠️  Creating conversation despite error (for agent visibility)...`);
        
        const handoffResult = await createHandoffConversation(
          user,
          payload.partDescription,
          `Automation: error (${error.message})`,
          payload.webhookRequestId || jobId
        );
        
        conversation = handoffResult.conversation;
        
        // Add error info to conversation
        conversation.preHandoff = {
          n8n: {
            status: preHandoffResult?.status || 'failed',
            results: [],
            errorCode: 'WORKER_ERROR',
            errorMessage: error.message,
            meta: {
              requestId: request.requestId,
              jobId,
              durationMs: n8nDuration,
              attempts: request.attempts,
              timestamp: new Date(),
            },
          },
        };
        
        conversation.automation = {
          n8nStatus: 'failed',
          autoResultsSent: false,
          failure: true,
        };
        
        await conversation.save();
        
        console.log(`[WORKER] ✅ Error conversation created: ${conversation._id}`);
        
      } catch (convError) {
        console.error(`[WORKER] ❌ Failed to create error conversation:`, convError.message);
        // Continue to update request with error
      }
    }
    
    // Update AutoLinksRequest with error status
    if (!request.isTerminal()) {
      request.setError(
        error.name || 'WORKER_ERROR',
        error.message,
        {
          n8nDurationMs: n8nDuration,
          conversationId: conversation?._id,
        }
      );
      await request.save();
      console.log(`[WORKER] ✅ AutoLinksRequest updated with error status`);
    }
    
    // Re-throw to mark job as failed in BullMQ
    throw error;
  }
}
