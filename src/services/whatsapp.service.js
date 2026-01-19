import whatsappConfig from '../config/whatsapp.js';
import { getMessage } from '../i18n/index.js';
import { VEHICLE_CHOICE_REUSE_ID, VEHICLE_CHOICE_CHANGE_ID } from '../constants/whatsappButtons.js';

export async function sendTextMessage(recipientPhone, messageKey, params = {}, language = 'he') {
  try {
    const messageText = getMessage(language, messageKey, params);
    
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipientPhone,
      type: 'text',
      text: {
        body: messageText
      }
    };

    const url = whatsappConfig.getMessagesUrl();
    
    console.log(`📤 Sending WhatsApp message to ${recipientPhone} (${language}:${messageKey})`);

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${whatsappConfig.accessToken}`
      },
      body: JSON.stringify(payload)
    });

    const responseData = await response.json();

    if (!response.ok) {
      console.error('❌ WhatsApp API error:', {
        status: response.status,
        statusText: response.statusText,
        error: responseData
      });
      throw new Error(`WhatsApp API error: ${response.status} ${response.statusText}`);
    }

    console.log('✅ Message sent successfully:', responseData.messages?.[0]?.id || 'unknown');
    return {
      success: true,
      messageId: responseData.messages?.[0]?.id,
      data: responseData
    };

  } catch (error) {
    console.error('❌ Failed to send WhatsApp message:', error.message);
    
    if (error.cause) {
      console.error('   Cause:', error.cause);
    }

    return {
      success: false,
      error: error.message
    };
  }
}

export async function sendWelcomeMessage(recipientPhone, language = 'he') {
  return sendTextMessage(recipientPhone, 'welcome', {}, language);
}

export async function sendVehicleChoiceMessage({ to, lang = 'he', detailsBlock }) {
  try {
    const bodyText = getMessage(lang, 'reuseVehicleQuestion', { detailsBlock });
    const buttonUseSameTitle = getMessage(lang, 'reuseVehicleButtonUseSame', {});
    const buttonChangeTitle = getMessage(lang, 'reuseVehicleButtonChange', {});
    
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: {
          text: bodyText
        },
        action: {
          buttons: [
            {
              type: 'reply',
              reply: {
                id: VEHICLE_CHOICE_REUSE_ID,
                title: buttonUseSameTitle
              }
            },
            {
              type: 'reply',
              reply: {
                id: VEHICLE_CHOICE_CHANGE_ID,
                title: buttonChangeTitle
              }
            }
          ]
        }
      }
    };

    const url = whatsappConfig.getMessagesUrl();
    
    console.log(`📤 Sending WhatsApp interactive buttons to ${to} (${lang}:reuseVehicleQuestion)`);

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${whatsappConfig.accessToken}`
      },
      body: JSON.stringify(payload)
    });

    const responseData = await response.json();

    if (!response.ok) {
      console.error('❌ WhatsApp API error (interactive buttons):', {
        status: response.status,
        statusText: response.statusText,
        error: responseData
      });
      throw new Error(`WhatsApp API error: ${response.status} ${response.statusText}`);
    }

    console.log('✅ Interactive buttons sent successfully:', responseData.messages?.[0]?.id || 'unknown');
    return {
      success: true,
      messageId: responseData.messages?.[0]?.id,
      data: responseData,
      bodyText
    };

  } catch (error) {
    console.error('❌ Failed to send WhatsApp interactive buttons:', error.message);
    
    if (error.cause) {
      console.error('   Cause:', error.cause);
    }

    return {
      success: false,
      error: error.message
    };
  }
}

export async function markMessageAsRead(messageId) {
  try {
    const url = whatsappConfig.getMessagesUrl();
    
    const payload = {
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: messageId
    };

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${whatsappConfig.accessToken}`
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      console.warn('⚠️  Failed to mark message as read:', response.status);
    }

  } catch (error) {
    console.warn('⚠️  Error marking message as read:', error.message);
  }
}
