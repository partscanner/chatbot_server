// Meta WhatsApp Cloud API Provider
// Supports interactive buttons and read receipts

import { MessagingProvider } from './MessagingProvider.js';
import config, { logMessagingSend, redactPhone } from '../config/runtimeEnv.js';
import { getMessage } from '../i18n/index.js';
import { VEHICLE_CHOICE_REUSE_ID, VEHICLE_CHOICE_CHANGE_ID } from '../constants/whatsappButtons.js';
import { canSendTo } from '../services/messagingGuard.service.js';

const GRAPH_API_VERSION = 'v21.0';
const GRAPH_API_BASE_URL = 'https://graph.facebook.com';

export class MetaProvider extends MessagingProvider {
  constructor() {
    super();

    if (config.messagingProvider === 'meta') {
      if (!config.whatsapp.phoneNumberId) {
        throw new Error(
          `[MetaProvider] Missing WHATSAPP_PHONE_NUMBER_ID_${config.appEnv.toUpperCase()}. ` +
          `Required when MESSAGING_PROVIDER=meta and APP_ENV=${config.appEnv}`
        );
      }
      if (!config.whatsapp.accessToken) {
        throw new Error(
          `[MetaProvider] Missing WHATSAPP_ACCESS_TOKEN_${config.appEnv.toUpperCase()}. ` +
          `Required when MESSAGING_PROVIDER=meta and APP_ENV=${config.appEnv}`
        );
      }
    }

    this.phoneNumberId = config.whatsapp.phoneNumberId;
    this.accessToken = config.whatsapp.accessToken;
    this.verifyToken = config.whatsapp.verifyToken;
    this.graphApiBaseUrl = GRAPH_API_BASE_URL;
    this.graphApiVersion = GRAPH_API_VERSION;

    console.log(`[MetaProvider] Initialized for APP_ENV=${config.appEnv}`);
  }

  getMessagesUrl() {
    return `${this.graphApiBaseUrl}/${this.graphApiVersion}/${this.phoneNumberId}/messages`;
  }

  getProviderName() {
    return 'Meta';
  }

  // Meta verification: GET with hub.mode, hub.verify_token, hub.challenge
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
        message: 'Webhook verification failed',
      });
      return true;
    } catch (error) {
      console.error('❌ Error during Meta webhook verification:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Webhook verification error',
      });
      return true;
    }
  }

  // Meta structure: nested entry/changes/value format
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
                type: 'text',
              });
            } else if (msg.type === 'interactive' && msg.interactive) {
              if (msg.interactive.type === 'button_reply' && msg.interactive.button_reply) {
                const buttonId = msg.interactive.button_reply.id;
                const buttonTitle = msg.interactive.button_reply.title;

                // Map button IDs to synthetic text for backward compatibility
                let syntheticText;
                if (buttonId === VEHICLE_CHOICE_REUSE_ID) {
                  syntheticText = '1';
                } else if (buttonId === VEHICLE_CHOICE_CHANGE_ID) {
                  syntheticText = '2';
                } else {
                  syntheticText = buttonTitle || 'UNKNOWN_BUTTON';
                }

                console.log(`🔘 Button reply: ${buttonTitle} (${buttonId}) → mapped to "${syntheticText}"`);

                messages.push({
                  messageId: msg.id,
                  from: msg.from,
                  timestamp: msg.timestamp,
                  text: syntheticText,
                  type: 'text',
                  originalButtonId: buttonId,
                  originalButtonTitle: buttonTitle,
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
                type: 'image',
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

  async sendTextMessage(recipientPhone, messageKey, params = {}, language = 'he') {
    const safeSendCheck = canSendTo(recipientPhone);
    if (!safeSendCheck.allowed) {
      console.warn(`🛡️ [SAFE_SEND] Blocked message to ${redactPhone(recipientPhone)}: ${safeSendCheck.reason}`);
      logMessagingSend({
        action: 'blocked',
        provider: 'meta',
        recipient: recipientPhone,
        messageKey,
        allowed: false,
        reason: safeSendCheck.reason,
        success: false,
      });
      return {
        success: false,
        blocked: true,
        reason: safeSendCheck.reason,
      };
    }

    try {
      const messageText = getMessage(language, messageKey, params);

      const payload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipientPhone,
        type: 'text',
        text: {
          body: messageText,
        },
      };

      const url = this.getMessagesUrl();

      console.log(`📤 [Meta] Sending WhatsApp message to ${redactPhone(recipientPhone)} (${language}:${messageKey})`);

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.accessToken}`,
        },
        body: JSON.stringify(payload),
      });

      const responseData = await response.json();

      if (!response.ok) {
        console.error('❌ Meta WhatsApp API error:', {
          status: response.status,
          statusText: response.statusText,
          error: responseData,
        });
        logMessagingSend({
          action: 'send',
          provider: 'meta',
          recipient: recipientPhone,
          messageKey,
          allowed: true,
          reason: safeSendCheck.reason,
          success: false,
          error: `HTTP ${response.status}`,
        });
        throw new Error(`WhatsApp API error: ${response.status} ${response.statusText}`);
      }

      console.log('✅ [Meta] Message sent successfully:', responseData.messages?.[0]?.id || 'unknown');
      logMessagingSend({
        action: 'send',
        provider: 'meta',
        recipient: recipientPhone,
        messageKey,
        allowed: true,
        reason: safeSendCheck.reason,
        success: true,
      });
      return {
        success: true,
        messageId: responseData.messages?.[0]?.id,
        data: responseData,
      };
    } catch (error) {
      console.error('❌ [Meta] Failed to send WhatsApp message:', error.message);

      if (error.cause) {
        console.error('   Cause:', error.cause);
      }

      logMessagingSend({
        action: 'send',
        provider: 'meta',
        recipient: recipientPhone,
        messageKey,
        allowed: true,
        reason: safeSendCheck.reason,
        success: false,
        error: error.message,
      });

      return {
        success: false,
        error: error.message,
      };
    }
  }

  async sendVehicleChoiceMessage(options) {
    const { to, lang = 'he', detailsBlock } = options;

    const safeSendCheck = canSendTo(to);
    if (!safeSendCheck.allowed) {
      console.warn(`🛡️ [SAFE_SEND] Blocked vehicle choice message to ${redactPhone(to)}: ${safeSendCheck.reason}`);
      logMessagingSend({
        action: 'blocked',
        provider: 'meta',
        recipient: to,
        messageKey: 'reuseVehicleQuestion',
        allowed: false,
        reason: safeSendCheck.reason,
        success: false,
      });
      return {
        success: false,
        blocked: true,
        reason: safeSendCheck.reason,
      };
    }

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
            text: bodyText,
          },
          action: {
            buttons: [
              {
                type: 'reply',
                reply: {
                  id: VEHICLE_CHOICE_REUSE_ID,
                  title: buttonUseSameTitle,
                },
              },
              {
                type: 'reply',
                reply: {
                  id: VEHICLE_CHOICE_CHANGE_ID,
                  title: buttonChangeTitle,
                },
              },
            ],
          },
        },
      };

      const url = this.getMessagesUrl();

      console.log(`📤 [Meta] Sending WhatsApp interactive buttons to ${redactPhone(to)} (${lang}:reuseVehicleQuestion)`);

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.accessToken}`,
        },
        body: JSON.stringify(payload),
      });

      const responseData = await response.json();

      if (!response.ok) {
        console.error('❌ Meta WhatsApp API error (interactive buttons):', {
          status: response.status,
          statusText: response.statusText,
          error: responseData,
        });
        logMessagingSend({
          action: 'send',
          provider: 'meta',
          recipient: to,
          messageKey: 'reuseVehicleQuestion',
          allowed: true,
          reason: safeSendCheck.reason,
          success: false,
          error: `HTTP ${response.status}`,
        });
        throw new Error(`WhatsApp API error: ${response.status} ${response.statusText}`);
      }

      console.log('✅ [Meta] Interactive buttons sent successfully:', responseData.messages?.[0]?.id || 'unknown');
      logMessagingSend({
        action: 'send',
        provider: 'meta',
        recipient: to,
        messageKey: 'reuseVehicleQuestion',
        allowed: true,
        reason: safeSendCheck.reason,
        success: true,
      });
      return {
        success: true,
        messageId: responseData.messages?.[0]?.id,
        data: responseData,
        bodyText,
      };
    } catch (error) {
      console.error('❌ [Meta] Failed to send WhatsApp interactive buttons:', error.message);

      if (error.cause) {
        console.error('   Cause:', error.cause);
      }

      logMessagingSend({
        action: 'send',
        provider: 'meta',
        recipient: to,
        messageKey: 'reuseVehicleQuestion',
        allowed: true,
        reason: safeSendCheck.reason,
        success: false,
        error: error.message,
      });

      return {
        success: false,
        error: error.message,
      };
    }
  }

  async markMessageAsRead(messageId) {
    try {
      const url = this.getMessagesUrl();

      const payload = {
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: messageId,
      };

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.accessToken}`,
        },
        body: JSON.stringify(payload),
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
