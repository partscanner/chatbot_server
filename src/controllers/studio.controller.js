// Studio webhook handler for Twilio Studio bot integration
// Twilio Studio sends malformed JSON (raw newlines in body field)
// Uses express.text() + manual parsing instead of express.json()

import { handleStudioMessage } from '../services/studio.conversation.service.js';
import { getMessage } from '../i18n/index.js';
import { getOrCreateRequestId, shortId } from '../utils/requestId.js';

// Twilio Studio sends raw newlines in JSON string fields (invalid JSON)
// Try standard parse, fall back to regex extraction if needed
function parseStudioJsonSafely(rawBody) {
  if (typeof rawBody === 'object' && rawBody !== null) {
    return { success: true, payload: rawBody };
  }

  if (typeof rawBody !== 'string') {
    return { success: false, error: `Expected string body, got ${typeof rawBody}` };
  }

  const trimmed = rawBody.trim();
  
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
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
      // Fallthrough
    }
    return { success: false, error: 'Body is not valid JSON or URL-encoded' };
  }

  try {
    const payload = JSON.parse(trimmed);
    return { success: true, payload };
  } catch (err) {
    console.warn(`[StudioWebhook] ⚠️ Standard JSON.parse failed: ${err.message}`);
    console.warn(`[StudioWebhook] ⚠️ Attempting fallback extraction of key fields`);
  }

  // Regex fallback for malformed JSON
  try {
    const payload = {};
    
    const fromMatch = trimmed.match(/"(?:from|From)"\s*:\s*"([^"]+)"/);
    if (fromMatch) {
      payload.from = fromMatch[1];
    }
    
    // Body field may contain raw newlines
    const bodyKeyMatch = trimmed.match(/"(?:body|Body)"\s*:\s*"/);
    if (bodyKeyMatch) {
      const bodyStart = bodyKeyMatch.index + bodyKeyMatch[0].length;
      let bodyEnd = -1;
      for (let i = bodyStart; i < trimmed.length; i++) {
        const char = trimmed[i];
        if (char === '"' && trimmed[i - 1] !== '\\') {
          const afterQuote = trimmed.substring(i + 1).trim();
          if (afterQuote.startsWith('}') || afterQuote.startsWith(',')) {
            bodyEnd = i;
            break;
          }
        }
      }
      
      if (bodyEnd > bodyStart) {
        payload.body = trimmed.substring(bodyStart, bodyEnd);
        console.log(`[StudioWebhook] ✅ Extracted body via regex: "${payload.body.substring(0, 50)}..."`);
      }
    }
    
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

// Supports both PascalCase (Twilio standard) and lowercase (backward compatibility)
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

// Studio MUST send `reply` to customer even when handoff=true
// Otherwise NO_RESULTS message won't reach customer
export function buildStudioResponse({ handoff, reply, handoffMessage }) {
  return {
    handoff: Boolean(handoff),
    reply: reply || '',
    handoff_message: handoffMessage || null
  };
}

async function handleStudioBotWebhookCore(payload, res, requestId) {
    const rid = shortId(requestId);
    const { from, body: messageBody, waId, conversationSid, flowSid, executionSid } = payload;
    
  console.log(`[StudioWebhook][rid:${rid}] 📨 Extracted - From: "${from}", Body: "${messageBody ? messageBody.substring(0, 100) : '(empty)'}..."`);
    
    if (!from || !messageBody) {
      console.error(`[StudioWebhook][rid:${rid}] ❌ Missing required fields: From or Body`);
      console.error(`[StudioWebhook][rid:${rid}] ❌ from="${from}", messageBody="${messageBody}"`);
      return res.status(200).json(buildStudioResponse({
        handoff: false,
        reply: "I'm sorry, I didn't receive your message properly. Could you please try again?",
        handoffMessage: null
      }));
    }
    
    const normalizedPhone = from.replace('whatsapp:', '').replace('+', '').trim();
    
    console.log(`[StudioWebhook][rid:${rid}] 📨 User: ${normalizedPhone}`);
  console.log(`[StudioWebhook][rid:${rid}] 💬 Message text (${messageBody.length} chars): "${messageBody.substring(0, 100)}${messageBody.length > 100 ? '...' : ''}"`);
    console.log(`[StudioWebhook][rid:${rid}] 🔀 Flow SID: ${flowSid || 'N/A'}`);
    console.log(`[StudioWebhook][rid:${rid}] 📍 Execution SID: ${executionSid || 'N/A'}`);
    console.log(`[StudioWebhook][rid:${rid}] 💬 Conversation SID: ${conversationSid || 'N/A'}`);
    
    const response = await handleStudioMessage(normalizedPhone, messageBody, requestId);
    
    console.log(`[StudioWebhook][rid:${rid}] ✅ Bot processing complete`);
    console.log(`[StudioWebhook][rid:${rid}]    Handoff: ${response.handoff ? 'YES' : 'NO'}`);
    console.log(`[StudioWebhook][rid:${rid}]    Reply: "${response.reply.substring(0, 100)}${response.reply.length > 100 ? '...' : ''}"`);
    if (response.handoff_message) {
      console.log(`[StudioWebhook][rid:${rid}]    Handoff message: "${response.handoff_message.substring(0, 100)}..."`);
    }
    
    if (response.handoff && response.reply) {
      console.log(`[StudioWebhook][rid:${rid}] ⚠️  CRITICAL: handoff=YES + reply present`);
      console.log(`[StudioWebhook][rid:${rid}] 📢 Studio MUST send this reply to customer BEFORE handoff!`);
      console.log(`[StudioWebhook][rid:${rid}] 📢 Reply text: "${response.reply}"`);
    }
    
    return res.status(200).json(buildStudioResponse({
      handoff: response.handoff,
      reply: response.reply,
      handoffMessage: response.handoff_message
    }));
}

export async function handleStudioBotWebhookSafe(req, res) {
  const requestId = getOrCreateRequestId(req);
  const rid = shortId(requestId);
  
  try {
    console.log(`[StudioWebhook][rid:${rid}] 📞 Received request from Twilio Studio`);
    console.log(`[StudioWebhook][rid:${rid}] 🔍 Method: ${req.method}, Path: ${req.path}, IP: ${req.ip}`);
    console.log(`[StudioWebhook][rid:${rid}] 📋 Content-Type: ${req.headers['content-type'] || 'not set'}`);
    
    const headerDiagnostics = {
      'content-type': req.headers['content-type'] || '(not set)',
      'x-studio-secret': req.headers['x-studio-secret'] ? '***' + req.headers['x-studio-secret'].slice(-4) : '(not set)',
      'user-agent': req.headers['user-agent'] || '(not set)',
      'x-forwarded-for': req.headers['x-forwarded-for'] || '(not set)',
    };
    console.log(`[StudioWebhook][rid:${rid}] 📋 Headers: ${JSON.stringify(headerDiagnostics)}`);
    
    const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    const truncatedRaw = rawBody.length > 500 ? rawBody.substring(0, 500) + '...[TRUNCATED]' : rawBody;
    console.log(`[StudioWebhook][rid:${rid}] 📨 Raw body (${rawBody.length} chars): ${truncatedRaw}`);
    
    const parseResult = parseStudioJsonSafely(req.body);
    
    if (!parseResult.success) {
      console.error(`[StudioWebhook][rid:${rid}] ❌ Failed to parse payload: ${parseResult.error}`);
      console.error(`[StudioWebhook][rid:${rid}] ❌ Raw body preview: ${truncatedRaw}`);
      
      // Return 200 to prevent Studio retries on parse failures
      return res.status(200).json(buildStudioResponse({
        handoff: false,
        reply: "מצטער, לא הצלחתי לקרוא את ההודעה. אנא נסה שוב.",
        handoffMessage: null
      }));
    }
    
    const payload = normalizeStudioPayload(parseResult.payload);
    return await handleStudioBotWebhookCore(payload, res, requestId);
    
  } catch (error) {
    console.error(`[StudioWebhook][rid:${rid}] ❌ Error processing Studio request:`, error);
    console.error(`[StudioWebhook][rid:${rid}]    Stack trace:`, error.stack);
    
    return res.status(200).json(buildStudioResponse({
      handoff: false,
      reply: "מצטער, נתקלתי בבעיה טכנית. אנא נסה שוב מאוחר יותר.",
      handoffMessage: null
    }));
  }
}

// @deprecated Use handleStudioBotWebhookSafe
export async function handleStudioBotWebhook(req, res) {
  return handleStudioBotWebhookSafe(req, res);
}

export default {
  handleStudioBotWebhook,
  handleStudioBotWebhookSafe
};
