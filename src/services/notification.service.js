import config from '../config/env.js';
import { sendInternalEmail } from './email.service.js';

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

async function sendEmailNotification(partRequest, user, session) {
  try {
    const normalizedChannels = config.notifications.channels
      .map(ch => ch.trim().toLowerCase())
      .filter(Boolean);
    
    const emailEnabled = normalizedChannels.includes('email');
    if (!emailEnabled) {
      console.log(`ℹ️  [NotificationService] Email notifications disabled`);
      console.log(`   NOTIFY_CHANNELS parsed: [${normalizedChannels.join(', ')}]`);
      console.log(`   'email' not found in channels, skipping notification`);
      return;
    }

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

async function sendWhatsAppNotification(partRequest, user, session) {
  console.log('ℹ️  [NotificationService] WhatsApp notifications are disabled.');
}

export async function notifyNewPartRequest(partRequest, user, session) {
  try {
    console.log(`📢 [NotificationService] New part request notification triggered`);
    console.log(`   Request ID: ${partRequest._id}`);
    console.log(`   Session ID: ${session._id}`);
    console.log(`   User: ${user.phone}`);
    console.log(`   Vehicle: ${partRequest.vehicle.plate}`);
    console.log(`   Part: ${partRequest.partDescription}`);
    
    console.log(`   [Config] APP_ENV: ${config.appEnv}`);
    console.log(`   [Config] NOTIFY_CHANNELS: [${config.notifications.channels.join(', ')}]`);
    console.log(`   [Config] NOTIFY_EMAIL_TO: ${config.notifications.emailTo ? '(configured)' : '(EMPTY)'}`);
    console.log(`   [Config] NOTIFY_EMAIL_FROM: ${config.notifications.emailFrom ? '(configured)' : '(EMPTY)'}`);

    await sendEmailNotification(partRequest, user, session);

  } catch (error) {
    // Never throw - conversation flow must continue even if notifications fail
    console.error(`❌ [NotificationService] Critical error in notifyNewPartRequest`);
    console.error(`   Error: ${error.message}`);
    console.error(`   Request ID: ${partRequest._id}`);
    if (error.stack) {
      console.error(`   Stack: ${error.stack.split('\n').slice(0, 3).join('\n')}`);
    }
  }
}

function buildConversationSummary(conversation, user) {
  const timestamp = conversation.createdAt || new Date();
  const userPhone = user?.phone || conversation.userPhone || 'Unknown';
  const partDescription = conversation.partDescription || 'Not provided';
  
  const lines = [
    '🔔 New Client in Panel',
    '',
    '⏰ Timestamp:',
    `   ${timestamp.toISOString()}`,
    '',
    '📱 User Information:',
    `   Phone: ${userPhone}`,
    `   User ID: ${user?._id || 'Unknown'}`,
    '',
    '💬 Conversation Details:',
    `   Conversation ID: ${conversation._id}`,
    `   Status: ${conversation.status}`,
    `   Workflow Status: ${conversation.workflowStatus}`,
  ];
  
  if (conversation.plate) {
    lines.push('', '🚗 Vehicle:');
    lines.push(`   Plate: ${conversation.plate}`);
    
    if (conversation.vehicle) {
      if (conversation.vehicle.make || conversation.vehicle.model) {
        const vehicleName = [conversation.vehicle.make, conversation.vehicle.model]
          .filter(Boolean)
          .join(' ');
        lines.push(`   Make/Model: ${vehicleName}`);
      }
      if (conversation.vehicle.year) {
        lines.push(`   Year: ${conversation.vehicle.year}`);
      }
    }
  }
  
  lines.push(
    '',
    '🔧 Part Request:',
    `   ${partDescription}`,
    ''
  );
  
  return lines.join('\n');
}

async function sendConversationEmailNotification(conversation, user) {
  try {
    const normalizedChannels = config.notifications.channels
      .map(ch => ch.trim().toLowerCase())
      .filter(Boolean);
    
    const emailEnabled = normalizedChannels.includes('email');
    if (!emailEnabled) {
      console.log(`ℹ️  [NotificationService] Email notifications disabled`);
      console.log(`   NOTIFY_CHANNELS parsed: [${normalizedChannels.join(', ')}]`);
      console.log(`   'email' not found in channels, skipping notification`);
      return;
    }
    
    if (!config.notifications.emailTo || config.notifications.emailTo.trim() === '') {
      console.warn(`⚠️  [NotificationService] Email recipient not configured (NOTIFY_EMAIL_TO is empty), skipping notification`);
      return;
    }
    
    const summary = buildConversationSummary(conversation, user);
    const subject = `New client in panel`;
    
    console.log(`📧 [NotificationService] Starting email send for new conversation...`);
    console.log(`   Conversation ID: ${conversation._id}`);
    console.log(`   User: ${user?.phone || conversation.userPhone}`);
    console.log(`   To: ${config.notifications.emailTo}`);
    console.log(`   From: ${config.notifications.emailFrom}`);
    console.log(`   Subject: ${subject}`);
    
    const result = await sendInternalEmail({
      to: config.notifications.emailTo,
      subject,
      text: summary
    });
    
    if (result.success) {
      console.log(`✅ [NotificationService] Notification sent successfully`);
      console.log(`   Message ID: ${result.messageId || 'N/A'}`);
      console.log(`   Recipient: ${config.notifications.emailTo}`);
      console.log(`   Conversation ID: ${conversation._id}`);
    } else {
      console.error(`❌ [NotificationService] Notification failed`);
      console.error(`   Error: ${result.error || 'Unknown error'}`);
      console.error(`   Conversation ID: ${conversation._id}`);
      console.error(`   Recipient: ${config.notifications.emailTo}`);
    }
    
  } catch (error) {
    console.error(`❌ [NotificationService] Exception during email send`);
    console.error(`   Error: ${error.message}`);
    console.error(`   Error Code: ${error.code || 'N/A'}`);
    console.error(`   Conversation ID: ${conversation._id}`);
  }
}

export async function notifyNewConversation(conversation, user) {
  try {
    console.log(`📢 [NotificationService] New conversation notification triggered`);
    console.log(`   Conversation ID: ${conversation._id}`);
    console.log(`   User: ${user?.phone || conversation.userPhone}`);
    console.log(`   Workflow Status: ${conversation.workflowStatus}`);
    
    console.log(`   [Config] APP_ENV: ${config.appEnv}`);
    console.log(`   [Config] NOTIFY_CHANNELS: [${config.notifications.channels.join(', ')}]`);
    console.log(`   [Config] NOTIFY_EMAIL_TO: ${config.notifications.emailTo ? '(configured)' : '(EMPTY)'}`);
    console.log(`   [Config] NOTIFY_EMAIL_FROM: ${config.notifications.emailFrom ? '(configured)' : '(EMPTY)'}`);
    
    await sendConversationEmailNotification(conversation, user);
    
  } catch (error) {
    // Never throw - conversation flow must continue even if notifications fail
    console.error(`❌ [NotificationService] Critical error in notifyNewConversation`);
    console.error(`   Error: ${error.message}`);
    console.error(`   Conversation ID: ${conversation._id}`);
    if (error.stack) {
      console.error(`   Stack: ${error.stack.split('\n').slice(0, 3).join('\n')}`);
    }
  }
}

export default {
  notifyNewPartRequest,
  notifyNewConversation
};
