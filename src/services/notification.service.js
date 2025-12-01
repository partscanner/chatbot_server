import config from '../config/env.js';
import { sendInternalEmail } from './email.service.js';

/**
 * Notification Service
 * 
 * Handles internal notifications when new part requests are created.
 * Currently supports: email notifications only.
 */

/**
 * Builds a human-readable summary of a part request.
 * 
 * @param {object} partRequest - PartRequest document
 * @param {object} user - User document
 * @param {object} session - Session document
 * @returns {string} Formatted text summary
 */
function buildPartRequestSummary(partRequest, user, session) {
  const lines = [
    '🔔 New Part Request Received',
    '',
    '📱 User Information:',
    `   Phone: ${user.phone}`,
    `   Language: ${user.language || 'he'}`,
    `   User ID: ${user._id}`,
    '',
    '🚗 Vehicle Details:',
    `   Plate: ${partRequest.vehicle.plate}`,
  ];

  if (partRequest.vehicle.make || partRequest.vehicle.model) {
    const vehicleName = [partRequest.vehicle.make, partRequest.vehicle.model]
      .filter(Boolean)
      .join(' ');
    lines.push(`   Make/Model: ${vehicleName}`);
  }

  if (partRequest.vehicle.year) {
    lines.push(`   Year: ${partRequest.vehicle.year}`);
  }

  if (partRequest.vehicle.color) {
    lines.push(`   Color: ${partRequest.vehicle.color}`);
  }

  lines.push(`   Data Source: ${partRequest.vehicle.isActiveData ? 'Active' : 'Inactive'}`);

  lines.push(
    '',
    '🔧 Requested Part:',
    `   ${partRequest.partDescription}`,
    '',
    '📊 Request Details:',
    `   Request ID: ${partRequest._id}`,
    `   Session ID: ${session._id}`,
    `   Origin: ${partRequest.origin}`,
    `   Status: ${partRequest.status}`,
    `   Created: ${partRequest.createdAt.toISOString()}`,
    ''
  );

  return lines.join('\n');
}

/**
 * Sends an email notification for a new part request.
 * 
 * @param {object} partRequest - PartRequest document
 * @param {object} user - User document
 * @param {object} session - Session document
 * @returns {Promise<void>}
 */
async function sendEmailNotification(partRequest, user, session) {
  try {
    const summary = buildPartRequestSummary(partRequest, user, session);
    const subject = `[PartScanner] New Part Request (WhatsApp)`;

    const result = await sendInternalEmail({
      to: config.notifications.emailTo,
      subject,
      text: summary
    });

    if (result.success) {
      console.log(`📨 [NotificationService] Internal email sent to ${config.notifications.emailTo}`);
    } else {
      console.error(`❌ [NotificationService] Failed to send internal email:`, result.error);
    }

  } catch (error) {
    console.error(`❌ [NotificationService] Error sending email notification:`, error.message);
  }
}

/**
 * WhatsApp notifications are disabled.
 * This function is kept as a no-op for backward compatibility.
 * 
 * @param {object} partRequest - PartRequest document (unused)
 * @param {object} user - User document (unused)
 * @param {object} session - Session document (unused)
 * @returns {Promise<void>}
 */
async function sendWhatsAppNotification(partRequest, user, session) {
  console.log('ℹ️  [NotificationService] WhatsApp notifications are disabled.');
}

/**
 * Notifies the team about a new part request via email.
 * WhatsApp notifications are disabled.
 * 
 * @param {object} partRequest - PartRequest document
 * @param {object} user - User document
 * @param {object} session - Session document
 * @returns {Promise<void>}
 */
export async function notifyNewPartRequest(partRequest, user, session) {
  try {
    console.log(`📢 [NotificationService] Sending email notification for part request ${partRequest._id}`);

    // Always send email notification (WhatsApp is disabled)
    await sendEmailNotification(partRequest, user, session);

  } catch (error) {
    // Never throw errors from notification service
    // The conversation flow must continue even if notifications fail
    console.error(`❌ [NotificationService] Critical error in notifyNewPartRequest:`, error.message);
  }
}

export default {
  notifyNewPartRequest
};

