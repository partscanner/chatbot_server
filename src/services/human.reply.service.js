import config from '../config/env.js';
import twilio from 'twilio';

// Bypasses i18n - human agents write messages directly
export async function sendRawTextMessage(recipientPhone, messageText) {
  const provider = config.messagingProvider || 'meta';
  
  if (provider === 'twilio') {
    return await sendViaTwilio(recipientPhone, messageText);
  } else {
    return await sendViaMeta(recipientPhone, messageText);
  }
}

async function sendViaTwilio(recipientPhone, messageText) {
  try {
    const accountSid = config.twilio.accountSid;
    const authToken = config.twilio.authToken;
    const fromNumber = config.twilio.whatsappNumber;
    
    const client = twilio(accountSid, authToken);
    
    const to = recipientPhone.startsWith('whatsapp:') 
      ? recipientPhone 
      : `whatsapp:+${recipientPhone}`;
    
    const from = fromNumber.startsWith('whatsapp:') 
      ? fromNumber 
      : `whatsapp:${fromNumber}`;
    
    console.log(`📤 [Twilio] Sending human reply to ${to}`);
    
    const message = await client.messages.create({
      from,
      to,
      body: messageText
    });
    
    console.log(`✅ [Twilio] Human reply sent:`, message.sid);
    
    return {
      success: true,
      messageId: message.sid,
      provider: 'twilio'
    };
    
  } catch (error) {
    console.error(`❌ [Twilio] Failed to send human reply:`, error.message);
    return {
      success: false,
      error: error.message,
      provider: 'twilio'
    };
  }
}

async function sendViaMeta(recipientPhone, messageText) {
  try {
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
    
    console.log(`📤 [Meta] Sending human reply to ${recipientPhone}`);
    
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
      console.error(`❌ [Meta] API error:`, responseData);
      throw new Error(`Meta API error: ${response.status} ${response.statusText}`);
    }
    
    console.log(`✅ [Meta] Human reply sent:`, responseData.messages?.[0]?.id);
    
    return {
      success: true,
      messageId: responseData.messages?.[0]?.id,
      provider: 'meta'
    };
    
  } catch (error) {
    console.error(`❌ [Meta] Failed to send human reply:`, error.message);
    return {
      success: false,
      error: error.message,
      provider: 'meta'
    };
  }
}

export default {
  sendRawTextMessage
};
