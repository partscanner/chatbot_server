/**
 * Agent Messaging Service
 * 
 * Handles sending WhatsApp messages from agents to customers.
 * Wraps the messaging provider to support raw text messages.
 */

import config from '../config/env.js';
import twilio from 'twilio';

/**
 * Send a raw text message from agent to customer via WhatsApp
 * 
 * @param {string} recipientPhone - Customer phone number (normalized format)
 * @param {string} messageText - Raw message text to send
 * @returns {Promise<{success: boolean, messageId?: string, error?: string}>}
 */
export async function sendAgentReply(recipientPhone, messageText) {
  try {
    const providerName = config.messagingProvider || 'meta';
    
    console.log(`[AgentMessaging] Sending agent reply via ${providerName}`);
    console.log(`[AgentMessaging] To: ${recipientPhone}`);
    console.log(`[AgentMessaging] Text: "${messageText.substring(0, 100)}..."`);

    if (providerName === 'meta') {
      return await sendViaMeta(recipientPhone, messageText);
    } else if (providerName === 'twilio') {
      return await sendViaTwilio(recipientPhone, messageText);
    } else {
      throw new Error(`Unknown messaging provider: ${providerName}`);
    }

  } catch (error) {
    console.error('[AgentMessaging] Error sending agent reply:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Send message via Meta WhatsApp Cloud API
 */
async function sendViaMeta(recipientPhone, messageText) {
  const phoneNumberId = config.whatsapp.phoneNumberId;
  const accessToken = config.whatsapp.accessToken;
  
  const url = `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`;
  
  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: recipientPhone,
    type: 'text',
    text: {
      body: messageText
    }
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${accessToken}`
    },
    body: JSON.stringify(payload)
  });

  const responseData = await response.json();

  if (!response.ok) {
    console.error('[AgentMessaging] Meta API error:', responseData);
    throw new Error(`Meta API error: ${response.status}`);
  }

  console.log('[AgentMessaging] ✅ Message sent via Meta:', responseData.messages?.[0]?.id);
  
  return {
    success: true,
    messageId: responseData.messages?.[0]?.id
  };
}

/**
 * Send message via Twilio WhatsApp API
 */
async function sendViaTwilio(recipientPhone, messageText) {
  const accountSid = config.twilio.accountSid;
  const authToken = config.twilio.authToken;
  const whatsappNumber = config.twilio.whatsappNumber;
  
  const client = twilio(accountSid, authToken);
  
  // Normalize phone numbers for Twilio (needs whatsapp: prefix)
  const normalizedTo = recipientPhone.startsWith('+') ? recipientPhone : `+${recipientPhone}`;
  const normalizedFrom = whatsappNumber.startsWith('+') ? whatsappNumber : `+${whatsappNumber}`;
  const twilioTo = normalizedTo.startsWith('whatsapp:') ? normalizedTo : `whatsapp:${normalizedTo}`;
  const twilioFrom = normalizedFrom.startsWith('whatsapp:') ? normalizedFrom : `whatsapp:${normalizedFrom}`;

  const message = await client.messages.create({
    from: twilioFrom,
    to: twilioTo,
    body: messageText
  });

  console.log('[AgentMessaging] ✅ Message sent via Twilio:', message.sid);
  
  return {
    success: true,
    messageId: message.sid
  };
}

export default {
  sendAgentReply
};

