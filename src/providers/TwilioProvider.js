// Twilio WhatsApp API Provider
// No interactive buttons support - uses text fallback
// No read receipts support

import { MessagingProvider } from './MessagingProvider.js';
import config, { logMessagingSend, redactPhone } from '../config/runtimeEnv.js';
import { getMessage } from '../i18n/index.js';
import twilio from 'twilio';
import { canSendTo } from '../services/messagingGuard.service.js';

export class TwilioProvider extends MessagingProvider {
  constructor() {
    super();

    if (config.messagingProvider === 'twilio') {
      if (!config.twilio.accountSid) {
        throw new Error(
          `[TwilioProvider] Missing TWILIO_ACCOUNT_SID_${config.appEnv.toUpperCase()}. ` +
          `Required when MESSAGING_PROVIDER=twilio and APP_ENV=${config.appEnv}`
        );
      }
      if (!config.twilio.authToken) {
        throw new Error(
          `[TwilioProvider] Missing TWILIO_AUTH_TOKEN_${config.appEnv.toUpperCase()}. ` +
          `Required when MESSAGING_PROVIDER=twilio and APP_ENV=${config.appEnv}`
        );
      }
      if (!config.twilio.whatsappNumber) {
        throw new Error(
          `[TwilioProvider] Missing TWILIO_WHATSAPP_NUMBER_${config.appEnv.toUpperCase()}. ` +
          `Required when MESSAGING_PROVIDER=twilio and APP_ENV=${config.appEnv}`
        );
      }
    }

    this.accountSid = config.twilio.accountSid;
    this.authToken = config.twilio.authToken;
    this.whatsappNumber = config.twilio.whatsappNumber;
    this.client = twilio(this.accountSid, this.authToken);

    console.log(`[TwilioProvider] Initialized for APP_ENV=${config.appEnv}`);
  }

  getProviderName() {
    return 'Twilio';
  }

  // TODO: Implement HMAC-SHA256 signature validation
  verifyWebhook(req, res) {
    if (req.method === 'GET') {
      return res.status(200).send('Twilio webhook endpoint (GET not used for verification)');
    }
    return false;
  }

  async sendTextMessage(recipientPhone, messageKey, params = {}, language = 'he') {
    const safeSendCheck = canSendTo(recipientPhone);
    if (!safeSendCheck.allowed) {
      console.warn(`🛡️ [SAFE_SEND] Blocked message to ${redactPhone(recipientPhone)}: ${safeSendCheck.reason}`);
      logMessagingSend({
        action: 'blocked',
        provider: 'twilio',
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

    const messageText = getMessage(messageKey, language, params);
    const from = `whatsapp:${this.whatsappNumber}`;
    const to = recipientPhone.startsWith('whatsapp:')
      ? recipientPhone
      : `whatsapp:+${recipientPhone}`;

    try {
      console.log(`[TwilioProvider] Sending message to ${redactPhone(recipientPhone)}`);

      const message = await this.client.messages.create({
        from,
        to,
        body: messageText
      });

      console.log(`✅ [TwilioProvider] Message sent successfully. SID: ${message.sid}`);

      logMessagingSend({
        action: 'send_text',
        provider: 'twilio',
        recipient: recipientPhone,
        messageKey,
        allowed: true,
        success: true,
        messageSid: message.sid,
      });

      return {
        success: true,
        messageId: message.sid
      };

    } catch (error) {
      console.error(`❌ [TwilioProvider] Failed to send message to ${redactPhone(recipientPhone)}:`, error.message);

      logMessagingSend({
        action: 'send_text',
        provider: 'twilio',
        recipient: recipientPhone,
        messageKey,
        allowed: true,
        success: false,
        error: error.message,
      });

      throw error;
    }
  }

  // Twilio doesn't support interactive buttons - sends text fallback
  async sendButtonMessage(recipientPhone, bodyText, buttons, language = 'he') {
    const safeSendCheck = canSendTo(recipientPhone);
    if (!safeSendCheck.allowed) {
      console.warn(`🛡️ [SAFE_SEND] Blocked button message to ${redactPhone(recipientPhone)}: ${safeSendCheck.reason}`);
      logMessagingSend({
        action: 'blocked',
        provider: 'twilio',
        recipient: recipientPhone,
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

    const buttonText = buttons
      .map((btn, idx) => `${idx + 1}. ${btn.text}`)
      .join('\n');

    const fallbackText = `${bodyText}\n\n${buttonText}\n\n${getMessage('buttons.fallback', language)}`;

    const from = `whatsapp:${this.whatsappNumber}`;
    const to = recipientPhone.startsWith('whatsapp:')
      ? recipientPhone
      : `whatsapp:+${recipientPhone}`;

    try {
      console.log(`[TwilioProvider] Sending button fallback message to ${redactPhone(recipientPhone)}`);

      const message = await this.client.messages.create({
        from,
        to,
        body: fallbackText
      });

      console.log(`✅ [TwilioProvider] Button fallback message sent. SID: ${message.sid}`);

      logMessagingSend({
        action: 'send_button_fallback',
        provider: 'twilio',
        recipient: recipientPhone,
        allowed: true,
        success: true,
        messageSid: message.sid,
        buttonCount: buttons.length,
      });

      return {
        success: true,
        messageId: message.sid,
        fallback: true
      };

    } catch (error) {
      console.error(`❌ [TwilioProvider] Failed to send button message to ${redactPhone(recipientPhone)}:`, error.message);

      logMessagingSend({
        action: 'send_button_fallback',
        provider: 'twilio',
        recipient: recipientPhone,
        allowed: true,
        success: false,
        error: error.message,
      });

      throw error;
    }
  }

  // Twilio doesn't support read receipts - no-op
  async markMessageAsRead(recipientPhone, messageId) {
    console.log(`[TwilioProvider] markMessageAsRead called but not supported - ignoring`);
    return { success: true, supported: false };
  }
}
