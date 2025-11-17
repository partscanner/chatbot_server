import PartRequest from '../models/PartRequest.js';

/**
 * Support Tracking Service
 * 
 * Handles tracking of user messages after bot handoff for support visibility.
 * Phase 5: Support Dashboard & Admin API
 */

/**
 * Marks that a user has sent a message after bot handoff.
 * Updates the most recent PartRequest for the session to flag it as having unread messages.
 * 
 * @param {string} sessionId - Session ObjectId
 * @param {string} userId - User ObjectId  
 * @param {Date} [timestamp=new Date()] - Message timestamp
 * @returns {Promise<boolean>} - True if a PartRequest was updated, false otherwise
 */
export async function markUserMessageForSupport(sessionId, userId, timestamp = new Date()) {
  try {
    console.log(`📊 [SupportTrackingService] Marking user message for session ${sessionId}`);

    // Find the most recent PartRequest for this session
    const partRequest = await PartRequest
      .findOne({ session: sessionId })
      .sort({ createdAt: -1 });

    if (!partRequest) {
      console.log(`📊 [SupportTrackingService] No PartRequest found for session ${sessionId}, skipping`);
      return false;
    }

    // Update the PartRequest to mark unread
    partRequest.lastUserMessageAt = timestamp;
    partRequest.hasUnreadAfterBot = true;
    await partRequest.save();

    console.log(`✅ [SupportTrackingService] Marked PartRequest ${partRequest._id} as having unread messages`);
    return true;

  } catch (error) {
    // Never throw - this is support visibility only, not critical bot flow
    console.error(`❌ [SupportTrackingService] Error marking user message:`, error.message);
    return false;
  }
}

/**
 * Marks that support has read/responded to messages for a PartRequest.
 * Clears the hasUnreadAfterBot flag and updates lastSupportMessageAt.
 * 
 * This is typically called from the Admin API when support takes action.
 * 
 * @param {string} partRequestId - PartRequest ObjectId
 * @returns {Promise<boolean>} - True if updated, false otherwise
 */
export async function markAsReadBySupport(partRequestId) {
  try {
    console.log(`📊 [SupportTrackingService] Marking PartRequest ${partRequestId} as read by support`);

    const partRequest = await PartRequest.findById(partRequestId);

    if (!partRequest) {
      console.warn(`⚠️  [SupportTrackingService] PartRequest ${partRequestId} not found`);
      return false;
    }

    partRequest.hasUnreadAfterBot = false;
    partRequest.lastSupportMessageAt = new Date();
    await partRequest.save();

    console.log(`✅ [SupportTrackingService] PartRequest ${partRequestId} marked as read`);
    return true;

  } catch (error) {
    console.error(`❌ [SupportTrackingService] Error marking as read:`, error.message);
    return false;
  }
}

export default {
  markUserMessageForSupport,
  markAsReadBySupport
};

