import config from '../config/env.js';
import twilio from 'twilio';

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

async function sendViaTwilio(recipientPhone, messageText) {
  const accountSid = config.twilio.accountSid;
  const authToken = config.twilio.authToken;
  const whatsappNumber = config.twilio.whatsappNumber;
  
  const client = twilio(accountSid, authToken);
  
  let twilioFrom;
  if (whatsappNumber.startsWith('whatsapp:')) {
    twilioFrom = whatsappNumber;
  } else {
    const phoneWithPlus = whatsappNumber.startsWith('+') ? whatsappNumber : `+${whatsappNumber}`;
    twilioFrom = `whatsapp:${phoneWithPlus}`;
  }
  
  const phoneWithPlus = recipientPhone.startsWith('+') ? recipientPhone : `+${recipientPhone}`;
  const twilioTo = phoneWithPlus.startsWith('whatsapp:') ? phoneWithPlus : `whatsapp:${phoneWithPlus}`;

  console.log('[AgentMessaging] Twilio payload:', { 
    from: twilioFrom, 
    to: twilioTo, 
    bodyLength: messageText.length 
  });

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
