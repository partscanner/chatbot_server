import PartRequest from '../models/PartRequest.js';

export async function markUserMessageForSupport(sessionId, userId, timestamp = new Date()) {
  try {
    console.log(`📊 [SupportTrackingService] Marking user message for session ${sessionId}`);

    const partRequest = await PartRequest
      .findOne({ session: sessionId })
      .sort({ createdAt: -1 });

    if (!partRequest) {
      console.log(`📊 [SupportTrackingService] No PartRequest found for session ${sessionId}, skipping`);
      return false;
    }

    partRequest.lastUserMessageAt = timestamp;
    partRequest.hasUnreadAfterBot = true;
    await partRequest.save();

    console.log(`✅ [SupportTrackingService] Marked PartRequest ${partRequest._id} as having unread messages`);
    return true;

  } catch (error) {
    // Never throw - support visibility only, not critical
    console.error(`❌ [SupportTrackingService] Error marking user message:`, error.message);
    return false;
  }
}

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
