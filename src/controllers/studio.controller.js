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
 * Phase 1.3: CRITICAL FIX - Safe JSON parsing for malformed payloads
 * 
 * PROBLEM: Twilio Studio sometimes sends JSON where the "body" field contains
 * raw newline characters (not escaped as \n). This is technically invalid JSON
 * and causes express.json() to throw:
 *   "SyntaxError: Bad control character in string literal in JSON"
 * 
 * Example of problematic payload from production logs:
 * {
 *   "from": "whatsapp:+972545908505",
 *   "body": "9693967
 *   מכסה (פקק) למיכל דלק"
 * }
 * 
 * SOLUTION: We use express.text() for this route (configured in studio.routes.js)
 * and parse the JSON manually in this controller with a fallback that escapes
 * raw newlines before parsing. This allows us to handle both valid JSON and
 * Twilio's malformed JSON without crashing.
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
import { getOrCreateRequestId, shortId } from '../utils/requestId.js';

/**
 * Safely parse a JSON string that may contain raw newlines in string values.
 * 
 * Twilio Studio sometimes sends JSON with raw (unescaped) newlines inside
 * string fields, which is invalid JSON. This function attempts normal parsing
 * first, then falls back to regex-based extraction of key fields.
 * 
 * @param {string} rawBody - Raw JSON string from request body
 * @returns {{ success: boolean, payload?: object, error?: string }}
 */
function parseStudioJsonSafely(rawBody) {
  // Handle case where body is already an object (shouldn't happen with text parser, but be safe)
  if (typeof rawBody === 'object' && rawBody !== null) {
    return { success: true, payload: rawBody };
  }

  // Ensure we have a string to work with
  if (typeof rawBody !== 'string') {
    return { success: false, error: `Expected string body, got ${typeof rawBody}` };
  }

  const trimmed = rawBody.trim();
  
  // Check if it looks like JSON
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    // Not JSON - might be URL-encoded form data
    // Try to parse as URL-encoded
    try {
      const params = new URLSearchParams(trimmed);
      const payload = {};
      for (const [key, value] of params) {
        payload[key] = value;
      }
      if (Object.keys(payload).length > 0) {
        return { success: true, payload };
      }
    } catch (e) {
      // Not URL-encoded either
    }
    return { success: false, error: 'Body is not valid JSON or URL-encoded' };
  }

  // Try normal JSON.parse first
  try {
    const payload = JSON.parse(trimmed);
    return { success: true, payload };
  } catch (err) {
    // First attempt failed - likely has raw newlines in string values
    console.warn(`[StudioWebhook] ⚠️ Standard JSON.parse failed: ${err.message}`);
    console.warn(`[StudioWebhook] ⚠️ Attempting fallback extraction of key fields`);
  }

  // Fallback: Use regex to extract the key fields we need
  // This is more reliable than trying to fix the JSON structure
  try {
    const payload = {};
    
    // Extract "from" or "From" field - matches until the next quote
    const fromMatch = trimmed.match(/"(?:from|From)"\s*:\s*"([^"]+)"/);
    if (fromMatch) {
      payload.from = fromMatch[1];
    }
    
    // Extract "body" or "Body" field - this is the tricky one with newlines
    // Match from "body": " to the last " before }, or end of string
    // Use a greedy approach: find "body" and extract everything until we find ", or "}
    const bodyKeyMatch = trimmed.match(/"(?:body|Body)"\s*:\s*"/);
    if (bodyKeyMatch) {
      const bodyStart = bodyKeyMatch.index + bodyKeyMatch[0].length;
      // Find the closing quote - it's the last " before either ", or }
      let bodyEnd = -1;
      let depth = 0;
      for (let i = bodyStart; i < trimmed.length; i++) {
        const char = trimmed[i];
        if (char === '"' && trimmed[i - 1] !== '\\') {
          // This could be the end of the body value
          // Check if what follows is }, or ,
          const afterQuote = trimmed.substring(i + 1).trim();
          if (afterQuote.startsWith('}') || afterQuote.startsWith(',')) {
            bodyEnd = i;
            break;
          }
        }
      }
      
      if (bodyEnd > bodyStart) {
        // Extract the body, preserving newlines (they're actually what the user typed)
        payload.body = trimmed.substring(bodyStart, bodyEnd);
        console.log(`[StudioWebhook] ✅ Extracted body via regex: "${payload.body.substring(0, 50)}..."`);
      }
    }
    
    // Extract other common fields if present
    const waIdMatch = trimmed.match(/"(?:waId|WaId)"\s*:\s*"([^"]+)"/);
    if (waIdMatch) payload.waId = waIdMatch[1];
    
    const numMediaMatch = trimmed.match(/"(?:numMedia|NumMedia)"\s*:\s*"?(\d+)"?/);
    if (numMediaMatch) payload.numMedia = numMediaMatch[1];
    
    if (payload.from || payload.body) {
      console.log(`[StudioWebhook] ✅ Fallback extraction succeeded`);
      return { success: true, payload };
    }
    
    return { success: false, error: 'Could not extract required fields via regex' };
  } catch (err2) {
    console.error(`[StudioWebhook] ❌ Fallback extraction failed: ${err2.message}`);
    return { success: false, error: err2.message };
  }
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
/**
 * Build Studio response in expected format.
 * 
 * CRITICAL: Studio MUST send `reply` to customer BEFORE handoff.
 * If Studio ignores `reply` when `handoff=true`, the NO_RESULTS message
 * will not reach the customer.
 * 
 * Response format:
 * {
 *   handoff: boolean,         // Whether to transfer to human agent
 *   reply: string,            // MUST be sent to customer (even when handoff=true)
 *   handoff_message: string   // Additional message for agent (optional)
 * }
 * 
 * @param {object} params
 * @param {boolean} params.handoff - Whether handoff is needed
 * @param {string} params.reply - Customer-facing message (ALWAYS send this)
 * @param {string|null} params.handoffMessage - Agent-facing message
 * @returns {object} Studio-compatible response
 */
export function buildStudioResponse({ handoff, reply, handoffMessage }) {
  return {
    handoff: Boolean(handoff),
    reply: reply || '',
    handoff_message: handoffMessage || null
  };
}


/**
 * Core Studio webhook handler (internal)
 * 
 * This is the core business logic, extracted so it can be called by
 * the safe handler after parsing. Do not call directly from routes.
 * 
 * @param {object} payload - Normalized payload with from, body, etc.
 * @param {object} res - Express response object
 * @param {string} requestId - Request correlation ID for tracing
 * @returns {Promise<void>}
 */
async function handleStudioBotWebhookCore(payload, res, requestId) {
    const rid = shortId(requestId);
    const { from, body: messageBody, waId, conversationSid, flowSid, executionSid } = payload;
    
    // DEBUG: Log what we extracted from the body
  console.log(`[StudioWebhook][rid:${rid}] 📨 Extracted - From: "${from}", Body: "${messageBody ? messageBody.substring(0, 100) : '(empty)'}..."`);
    
    // Validate required fields
    if (!from || !messageBody) {
      console.error(`[StudioWebhook][rid:${rid}] ❌ Missing required fields: From or Body`);
      console.error(`[StudioWebhook][rid:${rid}] ❌ from="${from}", messageBody="${messageBody}"`);
      // Return 200 with safe fallback (don't break Studio flow)
      return res.status(200).json(buildStudioResponse({
        handoff: false,
        reply: "I'm sorry, I didn't receive your message properly. Could you please try again?",
        handoffMessage: null
      }));
    }
    
    // Normalize phone number: remove "whatsapp:" prefix and leading "+"
    const normalizedPhone = from.replace('whatsapp:', '').replace('+', '').trim();
    
    console.log(`[StudioWebhook][rid:${rid}] 📨 User: ${normalizedPhone}`);
  console.log(`[StudioWebhook][rid:${rid}] 💬 Message text (${messageBody.length} chars): "${messageBody.substring(0, 100)}${messageBody.length > 100 ? '...' : ''}"`);
    console.log(`[StudioWebhook][rid:${rid}] 🔀 Flow SID: ${flowSid || 'N/A'}`);
    console.log(`[StudioWebhook][rid:${rid}] 📍 Execution SID: ${executionSid || 'N/A'}`);
    console.log(`[StudioWebhook][rid:${rid}] 💬 Conversation SID: ${conversationSid || 'N/A'}`);
    
    // Process message through state machine with requestId for tracing
    const response = await handleStudioMessage(normalizedPhone, messageBody, requestId);
    
    console.log(`[StudioWebhook][rid:${rid}] ✅ Bot processing complete`);
    console.log(`[StudioWebhook][rid:${rid}]    Handoff: ${response.handoff ? 'YES' : 'NO'}`);
    console.log(`[StudioWebhook][rid:${rid}]    Reply: "${response.reply.substring(0, 100)}${response.reply.length > 100 ? '...' : ''}"`);
    if (response.handoff_message) {
      console.log(`[StudioWebhook][rid:${rid}]    Handoff message: "${response.handoff_message.substring(0, 100)}..."`);
    }
    
    // CRITICAL: If handoff=true, Studio MUST send `reply` to customer BEFORE handoff
    if (response.handoff && response.reply) {
      console.log(`[StudioWebhook][rid:${rid}] ⚠️  CRITICAL: handoff=YES + reply present`);
      console.log(`[StudioWebhook][rid:${rid}] 📢 Studio MUST send this reply to customer BEFORE handoff!`);
      console.log(`[StudioWebhook][rid:${rid}] 📢 Reply text: "${response.reply}"`);
    }
    
    // Return JSON response in Studio-expected format
    return res.status(200).json(buildStudioResponse({
      handoff: response.handoff,
      reply: response.reply,
      handoffMessage: response.handoff_message
    }));
}

/**
 * Safe Studio bot webhook handler (main entry point)
 * 
 * POST /studio/bot-webhook
 * 
 * This handler receives the request body as raw text (via express.text() in routes)
 * and parses it safely to handle Twilio's malformed JSON (with raw newlines).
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
export async function handleStudioBotWebhookSafe(req, res) {
  // Generate or extract request ID for end-to-end tracing
  const requestId = getOrCreateRequestId(req);
  const rid = shortId(requestId);
  
  try {
    console.log(`[StudioWebhook][rid:${rid}] 📞 Received request from Twilio Studio`);
    console.log(`[StudioWebhook][rid:${rid}] 🔍 Method: ${req.method}, Path: ${req.path}, IP: ${req.ip}`);
    console.log(`[StudioWebhook][rid:${rid}] 📋 Content-Type: ${req.headers['content-type'] || 'not set'}`);
    
    // Log key headers for diagnostics (sanitize secrets)
    const headerDiagnostics = {
      'content-type': req.headers['content-type'] || '(not set)',
      'x-studio-secret': req.headers['x-studio-secret'] ? '***' + req.headers['x-studio-secret'].slice(-4) : '(not set)',
      'user-agent': req.headers['user-agent'] || '(not set)',
      'x-forwarded-for': req.headers['x-forwarded-for'] || '(not set)',
    };
    console.log(`[StudioWebhook][rid:${rid}] 📋 Headers: ${JSON.stringify(headerDiagnostics)}`);
    
    // Log raw body (truncated for safety)
    const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    const truncatedRaw = rawBody.length > 500 ? rawBody.substring(0, 500) + '...[TRUNCATED]' : rawBody;
    console.log(`[StudioWebhook][rid:${rid}] 📨 Raw body (${rawBody.length} chars): ${truncatedRaw}`);
    
    // Safely parse the JSON/form payload
    const parseResult = parseStudioJsonSafely(req.body);
    
    if (!parseResult.success) {
      console.error(`[StudioWebhook][rid:${rid}] ❌ Failed to parse payload: ${parseResult.error}`);
      console.error(`[StudioWebhook][rid:${rid}] ❌ Raw body preview: ${truncatedRaw}`);
      
      // Return 200 with safe fallback (don't break Studio flow)
      // We use 200 instead of 400 because Twilio might retry on non-2xx
      return res.status(200).json(buildStudioResponse({
        handoff: false,
        reply: "מצטער, לא הצלחתי לקרוא את ההודעה. אנא נסה שוב.",
        handoffMessage: null
      }));
    }
    
    // Normalize the payload (supports both PascalCase and lowercase)
    const payload = normalizeStudioPayload(parseResult.payload);
    
    // Call the core handler with the normalized payload and requestId
    return await handleStudioBotWebhookCore(payload, res, requestId);
    
  } catch (error) {
    console.error(`[StudioWebhook][rid:${rid}] ❌ Error processing Studio request:`, error);
    console.error(`[StudioWebhook][rid:${rid}]    Stack trace:`, error.stack);
    
    // Return 200 with safe fallback (don't break Studio flow)
    return res.status(200).json(buildStudioResponse({
      handoff: false,
      reply: "מצטער, נתקלתי בבעיה טכנית. אנא נסה שוב מאוחר יותר.",
      handoffMessage: null
    }));
  }
}

/**
 * Legacy handler - kept for backward compatibility
 * Use handleStudioBotWebhookSafe instead (handles malformed JSON)
 * @deprecated Use handleStudioBotWebhookSafe instead
 */
export async function handleStudioBotWebhook(req, res) {
  // Delegate to safe handler
  return handleStudioBotWebhookSafe(req, res);
}

export default {
  handleStudioBotWebhook,
  handleStudioBotWebhookSafe
};

