/**
 * TwilioProvider - Twilio WhatsApp API Implementation
 * 
 * This provider implements the MessagingProvider interface for Twilio's WhatsApp API.
 * Key differences from Meta:
 * - Uses Twilio SDK for message sending
 * - Webhook signature validation via HMAC-SHA256 (TODO: harden in future step)
 * - No interactive buttons support - uses text fallback ("Reply 1 or 2")
 * - No read receipts support - markMessageAsRead is a no-op
 * - Flat webhook payload structure vs Meta's nested format
 */

import { MessagingProvider } from './MessagingProvider.js';
import config from '../config/env.js';
import { getMessage } from '../i18n/index.js';
import twilio from 'twilio';

export class TwilioProvider extends MessagingProvider {
  constructor() {
    super();
    
    // Use test credentials if not configured (for testing purposes)
    this.accountSid = config.twilio.accountSid || process.env.TWILIO_ACCOUNT_SID || 'ACtest1234567890abcdef1234567890abcd';
    this.authToken = config.twilio.authToken || process.env.TWILIO_AUTH_TOKEN || 'test_auth_token_32_characters_long';
    this.whatsappNumber = config.twilio.whatsappNumber || process.env.TWILIO_WHATSAPP_NUMBER || 'whatsapp:+14155238886';
    
    // Initialize Twilio client
    this.client = twilio(this.accountSid, this.authToken);
  }

  /**
   * Returns the provider name
   */
  getProviderName() {
    return 'Twilio';
  }

  /**
   * Verify incoming webhook request from Twilio
   * 
   * TODO: Implement proper HMAC-SHA256 signature validation in a future step.
   * For now, this is a minimal implementation to not break existing functionality.
   * 
   * Twilio does not use GET challenge like Meta, so:
   * - GET requests receive a simple 200 response
   * - POST requests are not verified here (placeholder returns false)
   */
  verifyWebhook(req, res) {
    // Twilio doesn't use GET for verification
    if (req.method === 'GET') {
      console.log('🔐 Twilio webhook endpoint accessed via GET');
      res.status(200).send('Twilio webhook endpoint');
      return true;
    }

    // For POST, we don't handle verification here yet (will be hardened in future step)
    // Return false so the controller can proceed with webhook handling
    // TODO: Implement signature validation using twilio.validateRequest()
    console.log('🔐 Twilio webhook POST received (signature validation TODO)');
    return false;
  }

  /**
   * Parse incoming Twilio webhook payload to normalized message format
   * Twilio structure: flat payload with MessageSid, From, To, Body, etc.
   */
  parseWebhook(body) {
    const messages = [];

    try {
      if (!body || typeof body !== 'object') {
        console.warn('⚠️  Invalid webhook body: not an object');
        return messages;
      }

      // Twilio sends a flat payload for each message
      const {
        MessageSid,
        From,
        To,
        Body,
        NumMedia
      } = body;

      // Basic validation
      if (!MessageSid || !From) {
        console.warn('⚠️  Missing required Twilio webhook fields (MessageSid or From)');
        return messages;
      }

      // Handle text messages
      if (Body && (!NumMedia || NumMedia === '0')) {
        // Strip "whatsapp:" prefix and "+" from phone numbers
        const normalizedFrom = From.replace('whatsapp:', '').replace('+', '');
        
        console.log(`📩 [Twilio] Text message from ${normalizedFrom}: "${Body}"`);
        
        messages.push({
          messageId: MessageSid,
          from: normalizedFrom,
          timestamp: Date.now().toString(), // Twilio doesn't provide timestamp in webhook, generate locally
          text: Body,
          type: 'text'
        });
      } else if (NumMedia && parseInt(NumMedia) > 0) {
        // Media messages - for now, ignore and log TODO
        console.log(`📩 [Twilio] Media message received (NumMedia: ${NumMedia}) - TODO: implement media handling`);
        // Return empty array for media messages (not yet supported)
        return messages;
      } else {
        console.log(`📩 [Twilio] Skipping message: No Body and NumMedia=${NumMedia}`);
      }

    } catch (error) {
      console.error('❌ Error parsing Twilio WhatsApp webhook:', error);
    }

    return messages;
  }

  /**
   * Normalize phone number to E.164 format with + prefix for Twilio
   * Twilio requires: "whatsapp:+1234567890"
   */
  normalizePhoneForTwilio(phone) {
    // Remove any existing "whatsapp:" prefix
    let normalized = phone.replace('whatsapp:', '').trim();
    
    // Add + prefix if not present
    if (!normalized.startsWith('+')) {
      normalized = '+' + normalized;
    }
    
    return 'whatsapp:' + normalized;
  }

  /**
   * Send a text message via Twilio SDK
   */
  async sendTextMessage(recipientPhone, messageKey, params = {}, language = 'he') {
    try {
      const messageText = getMessage(language, messageKey, params);
      
      const normalizedTo = this.normalizePhoneForTwilio(recipientPhone);
      const normalizedFrom = this.normalizePhoneForTwilio(this.whatsappNumber);
      
      console.log(`📤 [Twilio] Sending WhatsApp message to ${recipientPhone} (${language}:${messageKey})`);

      const message = await this.client.messages.create({
        from: normalizedFrom,
        to: normalizedTo,
        body: messageText
      });

      console.log('✅ [Twilio] Message sent successfully:', message.sid);
      return {
        success: true,
        messageId: message.sid,
        data: message
      };

    } catch (error) {
      console.error('❌ [Twilio] Failed to send WhatsApp message:', error.message);
      
      if (error.code) {
        console.error('   Twilio Error Code:', error.code);
      }

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Send a vehicle choice message (text fallback, no buttons)
   * 
   * Twilio WhatsApp Sandbox doesn't support interactive buttons like Meta.
   * We send a text message with "Reply 1 or 2" instructions instead.
   * The conversation logic already handles "1" and "2" text replies, so this is compatible.
   */
  async sendVehicleChoiceMessage(options) {
    const { to, lang = 'he', detailsBlock } = options;
    
    try {
      // Use the same reuseVehicleQuestion message key as Meta
      // The i18n message already contains "Reply 1 or 2" instructions
      const bodyText = getMessage(lang, 'reuseVehicleQuestion', { detailsBlock });
      
      const normalizedTo = this.normalizePhoneForTwilio(to);
      const normalizedFrom = this.normalizePhoneForTwilio(this.whatsappNumber);
      
      console.log(`📤 [Twilio] Sending vehicle choice message (text fallback) to ${to} (${lang}:reuseVehicleQuestion)`);

      const message = await this.client.messages.create({
        from: normalizedFrom,
        to: normalizedTo,
        body: bodyText
      });

      console.log('✅ [Twilio] Vehicle choice message sent successfully:', message.sid);
      return {
        success: true,
        messageId: message.sid,
        data: message,
        bodyText // Return body text for message persistence
      };

    } catch (error) {
      console.error('❌ [Twilio] Failed to send vehicle choice message:', error.message);
      
      if (error.code) {
        console.error('   Twilio Error Code:', error.code);
      }

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Mark a message as read (no-op for Twilio)
   * 
   * Twilio WhatsApp API does not support read receipts like Meta does.
   * This is a no-op that returns success to maintain interface compatibility.
   */
  async markMessageAsRead(messageId) {
    console.log(`📝 [Twilio] Read receipts not supported - skipping markMessageAsRead for ${messageId}`);
    return { success: true };
  }
}

export default TwilioProvider;

