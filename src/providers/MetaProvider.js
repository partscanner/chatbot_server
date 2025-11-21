/**
 * MetaProvider - Meta WhatsApp Cloud API Implementation
 * 
 * This provider implements the MessagingProvider interface for Meta's WhatsApp Cloud API (Graph API).
 * It wraps the existing Meta-specific logic that was previously spread across:
 * - src/services/whatsapp.service.js (message sending)
 * - src/utils/webhookParser.js (webhook parsing)
 * - src/controllers/whatsapp.controller.js (webhook verification)
 * 
 * This provider maintains 100% backward compatibility with existing Meta behavior.
 */

import { MessagingProvider } from './MessagingProvider.js';
import config from '../config/env.js';
import { getMessage } from '../i18n/index.js';
import { VEHICLE_CHOICE_REUSE_ID, VEHICLE_CHOICE_CHANGE_ID } from '../constants/whatsappButtons.js';

const GRAPH_API_VERSION = 'v21.0';
const GRAPH_API_BASE_URL = 'https://graph.facebook.com';

export class MetaProvider extends MessagingProvider {
  constructor() {
    super();
    
    this.phoneNumberId = config.whatsapp.phoneNumberId;
    this.accessToken = config.whatsapp.accessToken;
    this.verifyToken = config.whatsapp.verifyToken;
    this.graphApiBaseUrl = GRAPH_API_BASE_URL;
    this.graphApiVersion = GRAPH_API_VERSION;
  }

  /**
   * Get the messages endpoint URL for Meta Graph API
   */
  getMessagesUrl() {
    return `${this.graphApiBaseUrl}/${this.graphApiVersion}/${this.phoneNumberId}/messages`;
  }

  /**
   * Returns the provider name
   */
  getProviderName() {
    return 'Meta';
  }

  /**
   * Verify incoming webhook request from Meta
   * Meta uses GET request with hub.mode, hub.verify_token, and hub.challenge
   */
  verifyWebhook(req, res) {
    try {
      const mode = req.query['hub.mode'];
      const token = req.query['hub.verify_token'];
      const challenge = req.query['hub.challenge'];

      console.log('🔐 Meta webhook verification request received');
      console.log(`   Mode: ${mode}`);
      console.log(`   Token: ${token ? '***' : 'missing'}`);
      console.log(`   Challenge: ${challenge ? 'present' : 'missing'}`);

      if (mode === 'subscribe' && token === this.verifyToken) {
        console.log('✅ Meta webhook verification successful');
        res.status(200).send(challenge);
        return true;
      }

      console.warn('⚠️  Meta webhook verification failed: token mismatch or invalid mode');
      res.status(403).json({
        error: 'Forbidden',
        message: 'Webhook verification failed'
      });
      return true;

    } catch (error) {
      console.error('❌ Error during Meta webhook verification:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Webhook verification error'
      });
      return true;
    }
  }

  /**
   * Parse incoming Meta webhook payload to normalized message format
   * Meta structure: nested entry/changes/value format
   */
  parseWebhook(body) {
    const messages = [];

    try {
      if (!body || typeof body !== 'object') {
        console.warn('⚠️  Invalid webhook body: not an object');
        return messages;
      }

      if (body.object !== 'whatsapp_business_account') {
        console.warn('⚠️  Webhook object type is not whatsapp_business_account:', body.object);
        return messages;
      }

      const entries = body.entry;
      if (!Array.isArray(entries)) {
        console.warn('⚠️  Webhook entry is not an array');
        return messages;
      }

      for (const entry of entries) {
        const changes = entry.changes;
        if (!Array.isArray(changes)) {
          continue;
        }

        for (const change of changes) {
          if (change.field !== 'messages') {
            continue;
          }

          const value = change.value;
          if (!value || !value.messages) {
            continue;
          }

          const incomingMessages = value.messages;
          if (!Array.isArray(incomingMessages)) {
            continue;
          }

          for (const msg of incomingMessages) {
            if (msg.type === 'text' && msg.text && msg.text.body) {
              messages.push({
                messageId: msg.id,
                from: msg.from,
                timestamp: msg.timestamp,
                text: msg.text.body,
                type: 'text'
              });
            } else if (msg.type === 'interactive' && msg.interactive) {
              // Handle interactive button replies
              if (msg.interactive.type === 'button_reply' && msg.interactive.button_reply) {
                const buttonId = msg.interactive.button_reply.id;
                const buttonTitle = msg.interactive.button_reply.title;
                
                // Map button IDs to synthetic text ("1" or "2") for backward compatibility
                let syntheticText;
                if (buttonId === VEHICLE_CHOICE_REUSE_ID) {
                  syntheticText = '1';
                } else if (buttonId === VEHICLE_CHOICE_CHANGE_ID) {
                  syntheticText = '2';
                } else {
                  // Unknown button, keep the title as text
                  syntheticText = buttonTitle || 'UNKNOWN_BUTTON';
                }
                
                console.log(`🔘 Button reply: ${buttonTitle} (${buttonId}) → mapped to "${syntheticText}"`);
                
                messages.push({
                  messageId: msg.id,
                  from: msg.from,
                  timestamp: msg.timestamp,
                  text: syntheticText,
                  type: 'text', // Map to 'text' for backward compatibility
                  originalButtonId: buttonId,
                  originalButtonTitle: buttonTitle
                });
              } else {
                console.log(`📩 Skipping interactive message type: ${msg.interactive?.type} (not supported yet)`);
              }
            } else if (msg.type === 'image' && msg.image) {
              messages.push({
                messageId: msg.id,
                from: msg.from,
                timestamp: msg.timestamp,
                imageId: msg.image.id,
                caption: msg.image.caption || '',
                mimeType: msg.image.mime_type,
                type: 'image'
              });
            } else {
              console.log(`📩 Skipping message type: ${msg.type} (not supported yet)`);
            }
          }
        }
      }
    } catch (error) {
      console.error('❌ Error parsing Meta WhatsApp webhook:', error);
    }

    return messages;
  }

  /**
   * Send a text message via Meta Graph API
   */
  async sendTextMessage(recipientPhone, messageKey, params = {}, language = 'he') {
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

      const url = this.getMessagesUrl();
      
      console.log(`📤 [Meta] Sending WhatsApp message to ${recipientPhone} (${language}:${messageKey})`);

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.accessToken}`
        },
        body: JSON.stringify(payload)
      });

      const responseData = await response.json();

      if (!response.ok) {
        console.error('❌ Meta WhatsApp API error:', {
          status: response.status,
          statusText: response.statusText,
          error: responseData
        });
        throw new Error(`WhatsApp API error: ${response.status} ${response.statusText}`);
      }

      console.log('✅ [Meta] Message sent successfully:', responseData.messages?.[0]?.id || 'unknown');
      return {
        success: true,
        messageId: responseData.messages?.[0]?.id,
        data: responseData
      };

    } catch (error) {
      console.error('❌ [Meta] Failed to send WhatsApp message:', error.message);
      
      if (error.cause) {
        console.error('   Cause:', error.cause);
      }

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Send a vehicle choice message with interactive buttons (Meta-specific)
   */
  async sendVehicleChoiceMessage(options) {
    const { to, lang = 'he', detailsBlock } = options;
    
    try {
      // Resolve body text using i18n
      const bodyText = getMessage(lang, 'reuseVehicleQuestion', { detailsBlock });
      
      // Resolve button titles using i18n
      const buttonUseSameTitle = getMessage(lang, 'reuseVehicleButtonUseSame', {});
      const buttonChangeTitle = getMessage(lang, 'reuseVehicleButtonChange', {});
      
      // Build Cloud API payload for interactive buttons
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

      const url = this.getMessagesUrl();
      
      console.log(`📤 [Meta] Sending WhatsApp interactive buttons to ${to} (${lang}:reuseVehicleQuestion)`);

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.accessToken}`
        },
        body: JSON.stringify(payload)
      });

      const responseData = await response.json();

      if (!response.ok) {
        console.error('❌ Meta WhatsApp API error (interactive buttons):', {
          status: response.status,
          statusText: response.statusText,
          error: responseData
        });
        throw new Error(`WhatsApp API error: ${response.status} ${response.statusText}`);
      }

      console.log('✅ [Meta] Interactive buttons sent successfully:', responseData.messages?.[0]?.id || 'unknown');
      return {
        success: true,
        messageId: responseData.messages?.[0]?.id,
        data: responseData,
        bodyText // Return body text for message persistence
      };

    } catch (error) {
      console.error('❌ [Meta] Failed to send WhatsApp interactive buttons:', error.message);
      
      if (error.cause) {
        console.error('   Cause:', error.cause);
      }

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Mark a message as read (Meta-specific)
   */
  async markMessageAsRead(messageId) {
    try {
      const url = this.getMessagesUrl();
      
      const payload = {
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: messageId
      };

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.accessToken}`
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        console.warn('⚠️  [Meta] Failed to mark message as read:', response.status);
        return { success: false };
      }

      return { success: true };

    } catch (error) {
      console.warn('⚠️  [Meta] Error marking message as read:', error.message);
      return { success: false };
    }
  }
}

export default MetaProvider;

