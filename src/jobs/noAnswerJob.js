/**
 * No-Answer Detection Job
 * 
 * Periodically checks for conversations where the agent has replied
 * but the customer hasn't responded within the configured threshold.
 * 
 * Conversations matching this criteria are marked as 'no_answer'.
 */

import Conversation from '../models/Conversation.js';
import config from '../config/env.js';
import { emitConversationUpdated } from '../services/socket.service.js';

let intervalId = null;

/**
 * Find and mark conversations as 'no_answer'
 * 
 * Criteria:
 * - status: 'open'
 * - workflowStatus: 'new' or 'in_progress' (not already no_answer, won, or lost)
 * - lastOutboundAt is set (agent has replied at least once)
 * - Either lastInboundAt is null OR lastInboundAt < lastOutboundAt
 *   (customer hasn't replied after the last agent message)
 * - lastOutboundAt is older than the threshold
 */
export async function checkNoAnswerConversations() {
  try {
    const noAnswerHours = config.workflow.noAnswerHours;
    const threshold = new Date(Date.now() - noAnswerHours * 60 * 60 * 1000);

    console.log(`[NoAnswerJob] Checking for no-answer conversations (threshold: ${noAnswerHours} hours ago)`);

    // Find candidates for no_answer status
    const candidates = await Conversation.find({
      status: 'open',
      workflowStatus: { $in: ['new', 'in_progress'] },
      lastOutboundAt: { $ne: null, $lte: threshold },
      $or: [
        { lastInboundAt: null },
        { $expr: { $lt: ['$lastInboundAt', '$lastOutboundAt'] } }
      ]
    });

    if (candidates.length === 0) {
      console.log(`[NoAnswerJob] No conversations to mark as no_answer`);
      return { updated: 0 };
    }

    console.log(`[NoAnswerJob] Found ${candidates.length} conversation(s) to mark as no_answer`);

    let updatedCount = 0;

    for (const conversation of candidates) {
      // Double-check: only update if still in eligible workflowStatus
      // (in case something changed between the query and now)
      if (!['new', 'in_progress'].includes(conversation.workflowStatus)) {
        console.log(`[NoAnswerJob] Skipping ${conversation._id} - workflowStatus already changed to ${conversation.workflowStatus}`);
        continue;
      }

      const previousStatus = conversation.workflowStatus;
      conversation.workflowStatus = 'no_answer';
      await conversation.save();

      console.log(`[NoAnswerJob] ✅ Marked conversation ${conversation._id} as no_answer (was: ${previousStatus})`);

      // Emit socket event for real-time frontend update
      const populatedConversation = await Conversation.findById(conversation._id)
        .populate('userId', 'phone language')
        .populate('assignedAgent', '_id name email role')
        .lean();

      emitConversationUpdated(populatedConversation);
      updatedCount++;
    }

    console.log(`[NoAnswerJob] Completed. Updated ${updatedCount} conversation(s)`);

    return { updated: updatedCount };

  } catch (error) {
    console.error('[NoAnswerJob] Error checking no-answer conversations:', error);
    return { updated: 0, error: error.message };
  }
}

/**
 * Start the no-answer check job
 * Runs at a configurable interval (default: every 10 minutes)
 */
export function startNoAnswerJob() {
  const intervalMinutes = config.workflow.noAnswerCheckIntervalMinutes;
  const intervalMs = intervalMinutes * 60 * 1000;

  console.log(`[NoAnswerJob] Starting no-answer check job (interval: ${intervalMinutes} minutes)`);
  console.log(`[NoAnswerJob] Threshold: ${config.workflow.noAnswerHours} hours without customer reply`);

  // Run immediately on startup
  checkNoAnswerConversations();

  // Then run at the configured interval
  intervalId = setInterval(checkNoAnswerConversations, intervalMs);

  return intervalId;
}

/**
 * Stop the no-answer check job
 */
export function stopNoAnswerJob() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
    console.log('[NoAnswerJob] Stopped no-answer check job');
  }
}

export default {
  checkNoAnswerConversations,
  startNoAnswerJob,
  stopNoAnswerJob
};

