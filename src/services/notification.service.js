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
    // Normalize channels: trim whitespace and lowercase
    const normalizedChannels = config.notifications.channels
      .map(ch => ch.trim().toLowerCase())
      .filter(Boolean);
    
    // Check if email notifications are enabled
    const emailEnabled = normalizedChannels.includes('email');
    if (!emailEnabled) {
      console.log(`ℹ️  [NotificationService] Email notifications disabled`);
      console.log(`   NOTIFY_CHANNELS parsed: [${normalizedChannels.join(', ')}]`);
      console.log(`   'email' not found in channels, skipping notification`);
      return;
    }

    // Check if recipient is configured
    if (!config.notifications.emailTo || config.notifications.emailTo.trim() === '') {
      console.warn(`⚠️  [NotificationService] Email recipient not configured (NOTIFY_EMAIL_TO is empty), skipping notification`);
      return;
    }

    const summary = buildPartRequestSummary(partRequest, user, session);
    const subject = `[PartScanner] New Part Request (WhatsApp)`;

    console.log(`📧 [NotificationService] Starting email send...`);
    console.log(`   Request ID: ${partRequest._id}`);
    console.log(`   Session ID: ${session._id}`);
    console.log(`   User: ${user.phone}`);
    console.log(`   To: ${config.notifications.emailTo}`);
    console.log(`   From: ${config.notifications.emailFrom}`);
    console.log(`   Subject: ${subject}`);

    const result = await sendInternalEmail({
      to: config.notifications.emailTo,
      subject,
      text: summary
    });

    if (result.success) {
      console.log(`✅ [NotificationService] Email send SUCCESS`);
      console.log(`   Message ID: ${result.messageId || 'N/A'}`);
      console.log(`   Recipient: ${config.notifications.emailTo}`);
      console.log(`   Request ID: ${partRequest._id}`);
    } else {
      console.error(`❌ [NotificationService] Email send FAILED`);
      console.error(`   Error: ${result.error || 'Unknown error'}`);
      console.error(`   Request ID: ${partRequest._id}`);
      console.error(`   Recipient: ${config.notifications.emailTo}`);
    }

  } catch (error) {
    console.error(`❌ [NotificationService] Exception during email send`);
    console.error(`   Error: ${error.message}`);
    console.error(`   Error Code: ${error.code || 'N/A'}`);
    console.error(`   Request ID: ${partRequest._id}`);
    console.error(`   Session ID: ${session._id}`);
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
    console.log(`📢 [NotificationService] New part request notification triggered`);
    console.log(`   Request ID: ${partRequest._id}`);
    console.log(`   Session ID: ${session._id}`);
    console.log(`   User: ${user.phone}`);
    console.log(`   Vehicle: ${partRequest.vehicle.plate}`);
    console.log(`   Part: ${partRequest.partDescription}`);
    
    // Log configuration state for debugging
    console.log(`   [Config] APP_ENV: ${config.appEnv}`);
    console.log(`   [Config] NOTIFY_CHANNELS: [${config.notifications.channels.join(', ')}]`);
    console.log(`   [Config] NOTIFY_EMAIL_TO: ${config.notifications.emailTo ? '(configured)' : '(EMPTY)'}`);
    console.log(`   [Config] NOTIFY_EMAIL_FROM: ${config.notifications.emailFrom ? '(configured)' : '(EMPTY)'}`);

    // Send email notification (respects NOTIFY_CHANNELS and NOTIFY_EMAIL_TO)
    await sendEmailNotification(partRequest, user, session);

  } catch (error) {
    // Never throw errors from notification service
    // The conversation flow must continue even if notifications fail
    console.error(`❌ [NotificationService] Critical error in notifyNewPartRequest`);
    console.error(`   Error: ${error.message}`);
    console.error(`   Request ID: ${partRequest._id}`);
    if (error.stack) {
      console.error(`   Stack: ${error.stack.split('\n').slice(0, 3).join('\n')}`);
    }
  }
}

export default {
  notifyNewPartRequest
};

