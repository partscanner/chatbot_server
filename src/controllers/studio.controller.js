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
 * 
 * State Machine Integration:
 * - Uses user-based finite-state machine from studio.conversation.service.js
 * - State is stored on User model (not Session)
 * - Each message is routed to appropriate handler based on user.state
 */

import { handleStudioMessage } from '../services/studio.conversation.service.js';
import { getMessage } from '../i18n/index.js';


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
    
    // DEBUG: Log the entire raw request body
    const rawBodyJson = JSON.stringify(req.body, null, 2);
    const truncatedBody = rawBodyJson.length > 2000 ? rawBodyJson.substring(0, 2000) + '...[TRUNCATED]' : rawBodyJson;
    console.log(`[StudioWebhook] 📨 Raw body: ${truncatedBody}`);
    
    // Normalize Twilio payload (supports both PascalCase and lowercase)
    const payload = normalizeStudioPayload(req.body);
    const { from, body: messageBody, waId, conversationSid, flowSid, executionSid } = payload;
    
    // DEBUG: Log what we extracted from the body
    console.log(`[StudioWebhook] 📨 Extracted from body - From: "${from}", Body: "${messageBody}"`);
    
    // Validate required fields
    if (!from || !messageBody) {
      console.error('[StudioWebhook] ❌ Missing required fields: From or Body');
      console.error(`[StudioWebhook] ❌ from="${from}", messageBody="${messageBody}"`);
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
    console.log(`[StudioWebhook] 💬 Message text that will be passed to state machine: "${messageBody}"`);
    console.log(`[StudioWebhook] 💬 Message length: ${messageBody.length} characters`);
    console.log(`[StudioWebhook] 🔀 Flow SID: ${flowSid || 'N/A'}`);
    console.log(`[StudioWebhook] 📍 Execution SID: ${executionSid || 'N/A'}`);
    console.log(`[StudioWebhook] 💬 Conversation SID: ${conversationSid || 'N/A'}`);
    
    // Process message through state machine
    // CRITICAL: We are passing messageBody directly from the current HTTP request
    const response = await handleStudioMessage(normalizedPhone, messageBody);
    
    console.log(`[StudioWebhook] ✅ Bot processing complete`);
    console.log(`[StudioWebhook]    Handoff: ${response.handoff ? 'YES' : 'NO'}`);
    console.log(`[StudioWebhook]    Reply: "${response.reply.substring(0, 100)}${response.reply.length > 100 ? '...' : ''}"`);
    if (response.handoff_message) {
      console.log(`[StudioWebhook]    Handoff message: "${response.handoff_message.substring(0, 100)}..."`);
    }
    
    // Return JSON response in Studio-expected format
    return res.status(200).json(buildStudioResponse({
      handoff: response.handoff,
      reply: response.reply,
      handoffMessage: response.handoff_message
    }));
    
  } catch (error) {
    console.error('[StudioWebhook] ❌ Error processing Studio request:', error);
    console.error('[StudioWebhook]    Stack trace:', error.stack);
    
    // Return 200 with safe fallback (don't break Studio flow)
    return res.status(200).json(buildStudioResponse({
      handoff: false,
      reply: "מצטער, נתקלתי בבעיה טכנית. אנא נסה שוב מאוחר יותר.",
      handoffMessage: null
    }));
  }
}

export default {
  handleStudioBotWebhook
};

