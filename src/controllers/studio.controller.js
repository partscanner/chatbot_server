/**
 * Studio Controller
 * 
 * Handles HTTP requests from Twilio Studio for bot logic execution.
 * 
 * Phase 1.1: Studio HTTP Integration
 * - Studio calls /studio/bot-webhook to execute bot logic
 * - Bot returns JSON with reply, handoff flag, and handoff message
 * - Does NOT send WhatsApp messages directly (Studio handles that)
 * 
 * Response format matches Studio flow requirements:
 * {
 *   "handoff": boolean,
 *   "reply": string,
 *   "handoff_message": string | null
 * }
 */

import { handleIncomingTextMessage } from '../services/conversation.service.js';
import Session from '../models/Session.js';
import User from '../models/User.js';
import PartRequest from '../models/PartRequest.js';
import { getMessage } from '../i18n/index.js';

/**
 * Creates a capturing messenger that collects bot replies instead of sending them.
 * 
 * @returns {object} Messenger object with sendText and sendVehicleChoice methods
 */
function createCapturingMessenger() {
  const messenger = {
    lastReply: null,
    lastLanguage: 'he',
    replyHistory: [], // Store all replies for multi-message scenarios
    
    async sendText({ to, messageKey, params = {}, language = 'he' }) {
      const text = getMessage(language, messageKey, params);
      
      console.log(`[StudioWebhook] 📝 Captured bot reply: ${messageKey} (${language})`);
      console.log(`[StudioWebhook]    Text preview: ${text.substring(0, 100)}...`);
      
      this.lastReply = text;
      this.lastLanguage = language;
      this.replyHistory.push({ text, language, messageKey });
      
      // Return success without calling real messaging provider
      return {
        success: true,
        messageId: null, // No real message ID since we're not sending
        text
      };
    },
    
    async sendVehicleChoice({ to, language = 'he', detailsBlock }) {
      // Build combined text representation (Studio will handle it as plain text)
      const bodyText = getMessage(language, 'reuseVehicleQuestion', { detailsBlock });
      
      console.log(`[StudioWebhook] 📝 Captured vehicle choice message (${language})`);
      console.log(`[StudioWebhook]    Text preview: ${bodyText.substring(0, 100)}...`);
      
      this.lastReply = bodyText;
      this.lastLanguage = language;
      this.replyHistory.push({ text: bodyText, language, messageKey: 'reuseVehicleQuestion' });
      
      return {
        success: true,
        messageId: null,
        text: bodyText,
        bodyText
      };
    }
  };
  
  return messenger;
}

/**
 * Normalizes Twilio Studio request payload to extract standard fields.
 * Accepts both PascalCase (Twilio standard) and lowercase (backward compatibility).
 * 
 * @param {object} body - Raw request body from Studio
 * @returns {object} Normalized payload with standard field names
 */
export function normalizeStudioPayload(body) {
  return {
    from: body.From || body.from,
    body: body.Body || body.body,
    waId: body.WaId || body.wa_id,
    conversationSid: body.ConversationSid || body.conversation_sid,
    flowSid: body.FlowSid || body.studio_flow_sid,
    executionSid: body.ExecutionSid || body.studio_execution_sid
  };
}

/**
 * Builds a Studio-compatible response object.
 * 
 * @param {object} params - Response parameters
 * @param {boolean} params.handoff - Whether to handoff to human
 * @param {string} params.reply - Bot reply message
 * @param {string|null} params.handoffMessage - Message for human agent (if handoff)
 * @returns {object} Studio response object
 */
export function buildStudioResponse({ handoff, reply, handoffMessage }) {
  return {
    handoff: Boolean(handoff),
    reply: reply || '',
    handoff_message: handoffMessage || null
  };
}

/**
 * Builds a handoff message for human agents with context about the request.
 * 
 * @param {object} session - Session document
 * @param {object} partRequest - PartRequest document (if exists)
 * @param {string} userPhone - User's phone number
 * @returns {string} Formatted message for human agent
 */
export function buildHandoffMessage(session, partRequest, userPhone) {
  const lines = [];
  
  lines.push('🔔 New customer handoff from bot');
  lines.push(`📱 Customer: ${userPhone}`);
  
  if (session.licensePlate) {
    lines.push(`🚗 Vehicle: ${session.licensePlate}`);
    
    if (session.vehicleMake || session.vehicleModel) {
      const vehicleName = [session.vehicleMake, session.vehicleModel].filter(Boolean).join(' ');
      lines.push(`   ${vehicleName}`);
    }
    
    if (session.vehicleYear) {
      lines.push(`   Year: ${session.vehicleYear}`);
    }
  }
  
  if (partRequest && partRequest.partDescription) {
    lines.push(`🔧 Requested part: ${partRequest.partDescription}`);
  }
  
  lines.push('');
  lines.push('Please assist this customer with their part request.');
  
  return lines.join('\n');
}

/**
 * Studio bot webhook handler
 * 
 * POST /studio/bot-webhook
 * 
 * Expected request body from Studio (Twilio standard fields):
 * {
 *   "From": "whatsapp:+972557700847",
 *   "Body": "user message text",
 *   "WaId": "972557700847",
 *   "ConversationSid": "CHxxxx",
 *   ... (other Twilio fields)
 * }
 * 
 * Response format (matching Studio flow requirements):
 * {
 *   "handoff": false,
 *   "reply": "bot reply message",
 *   "handoff_message": null | "message for human agent"
 * }
 */
export async function handleStudioBotWebhook(req, res) {
  try {
    console.log('[StudioWebhook] 📞 Received request from Twilio Studio');
    
    // Normalize Twilio payload (supports both PascalCase and lowercase)
    const payload = normalizeStudioPayload(req.body);
    const { from, body: messageBody, waId, conversationSid, flowSid, executionSid } = payload;
    
    // Validate required fields
    if (!from || !messageBody) {
      console.error('[StudioWebhook] ❌ Missing required fields: From or Body');
      // Return 200 with safe fallback (don't break Studio flow)
      return res.status(200).json(buildStudioResponse({
        handoff: false,
        reply: "I'm sorry, I didn't receive your message properly. Could you please try again?",
        handoffMessage: null
      }));
    }
    
    // Normalize phone number: remove "whatsapp:" prefix and leading "+"
    const normalizedPhone = from.replace('whatsapp:', '').replace('+', '').trim();
    
    console.log(`[StudioWebhook] 📨 User: ${normalizedPhone}`);
    console.log(`[StudioWebhook] 💬 Message: "${messageBody.substring(0, 100)}${messageBody.length > 100 ? '...' : ''}"`);
    console.log(`[StudioWebhook] 🔀 Flow SID: ${flowSid || 'N/A'}`);
    console.log(`[StudioWebhook] 📍 Execution SID: ${executionSid || 'N/A'}`);
    console.log(`[StudioWebhook] 💬 Conversation SID: ${conversationSid || 'N/A'}`);
    
    // Create capturing messenger
    const capturingMessenger = createCapturingMessenger();
    
    // Call conversation service with capturing messenger
    const result = await handleIncomingTextMessage(
      {
        from: normalizedPhone,
        text: messageBody,
        whatsappMessageId: executionSid || `studio_${Date.now()}`,
        rawPayload: {
          source: 'studio',
          From: from,
          Body: messageBody,
          WaId: waId,
          ConversationSid: conversationSid,
          FlowSid: flowSid,
          ExecutionSid: executionSid
        }
      },
      {
        messenger: capturingMessenger
      }
    );
    
    console.log(`[StudioWebhook] ✅ Bot processing complete`);
    console.log(`[StudioWebhook]    Session ID: ${result.sessionId}`);
    console.log(`[StudioWebhook]    Session Mode: ${result.mode}`);
    console.log(`[StudioWebhook]    Session State: ${result.state}`);
    console.log(`[StudioWebhook]    Actions: ${result.actions.join(', ')}`);
    
    // Look up current session and user to check for handoff
    const user = await User.findOne({ phone: normalizedPhone });
    const session = await Session.findById(result.sessionId);
    
    if (!session) {
      console.error(`[StudioWebhook] ⚠️  Session not found: ${result.sessionId}`);
      // Return 200 with safe fallback
      return res.status(200).json(buildStudioResponse({
        handoff: false,
        reply: "I'm having a technical issue. Please try sending your message again.",
        handoffMessage: null
      }));
    }
    
    // Check if we should handoff (session switched to HUMAN mode)
    const shouldHandoff = session.mode === 'HUMAN';
    
    console.log(`[StudioWebhook] 🤝 Handoff: ${shouldHandoff ? 'YES' : 'NO'}`);
    
    // Get the bot's reply from capturing messenger
    // If multiple messages were sent, combine them with newlines
    let reply = '';
    if (capturingMessenger.replyHistory.length > 0) {
      reply = capturingMessenger.replyHistory.map(r => r.text).join('\n\n');
    } else {
      // Fallback: no bot reply (shouldn't happen, but handle gracefully)
      reply = getMessage(session.language || 'he', 'didNotUnderstand', {});
      console.warn('[StudioWebhook] ⚠️  No bot reply captured, using fallback message');
    }
    
    // Build handoff message if handoff is triggered
    let handoffMessage = null;
    if (shouldHandoff) {
      const partRequest = await PartRequest.findOne({
        session: session._id,
        status: { $in: ['pending', 'in_progress'] }
      }).sort({ createdAt: -1 });
      
      handoffMessage = buildHandoffMessage(session, partRequest, normalizedPhone);
      
      console.log(`[StudioWebhook] 📝 Part Request ID: ${partRequest?._id || 'N/A'}`);
      console.log(`[StudioWebhook] 📋 Handoff message prepared for human agent`);
    }
    
    console.log(`[StudioWebhook] 📤 Sending response to Studio:`);
    console.log(`[StudioWebhook]    Handoff: ${shouldHandoff}`);
    console.log(`[StudioWebhook]    Reply: "${reply.substring(0, 100)}${reply.length > 100 ? '...' : ''}"`);
    if (handoffMessage) {
      console.log(`[StudioWebhook]    Handoff message: "${handoffMessage.substring(0, 100)}..."`);
    }
    
    // Return JSON response in Studio-expected format
    return res.status(200).json(buildStudioResponse({
      handoff: shouldHandoff,
      reply: reply,
      handoffMessage: handoffMessage
    }));
    
  } catch (error) {
    console.error('[StudioWebhook] ❌ Error processing Studio request:', error);
    console.error('[StudioWebhook]    Stack trace:', error.stack);
    
    // Return 200 with safe fallback (don't break Studio flow)
    return res.status(200).json(buildStudioResponse({
      handoff: false,
      reply: "Sorry, I'm having trouble right now. Please try again later.",
      handoffMessage: null
    }));
  }
}

export default {
  handleStudioBotWebhook
};

