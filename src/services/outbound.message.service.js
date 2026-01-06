import config from '../config/runtimeEnv.js';
import Conversation from '../models/Conversation.js';
import ConversationMessage from '../models/ConversationMessage.js';
import twilio from 'twilio';

const DRY_RUN_MODE = process.env.OUTBOUND_DRY_RUN === 'true';

if (DRY_RUN_MODE) {
  console.log('[OUTBOUND] ⚠️  DRY-RUN MODE ENABLED - Messages will not be sent');
}

async function sendViaTwilio(recipientPhone, messageText) {
  const accountSid = config.twilio.accountSid;
  const authToken = config.twilio.authToken;
  const whatsappNumber = config.twilio.whatsappNumber;
  
  const client = twilio(accountSid, authToken);
  
  let twilioFrom;
  if (whatsappNumber.startsWith('whatsapp:')) {
    twilioFrom = whatsappNumber;
  } else {
    const phoneWithPlus = whatsappNumber.startsWith('+') ? whatsappNumber : `+${whatsappNumber}`;
    twilioFrom = `whatsapp:${phoneWithPlus}`;
  }
  
  const phoneWithPlus = recipientPhone.startsWith('+') ? recipientPhone : `+${recipientPhone}`;
  const twilioTo = phoneWithPlus.startsWith('whatsapp:') ? phoneWithPlus : `whatsapp:${phoneWithPlus}`;
  
  const message = await client.messages.create({
    from: twilioFrom,
    to: twilioTo,
    body: messageText
  });

  console.log('[OUTBOUND] ✅ Message sent via Twilio:', message.sid);
  
  return {
    success: true,
    messageId: message.sid
  };
}

async function sendViaMeta(recipientPhone, messageText) {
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
    console.error('[OUTBOUND] Meta API error:', responseData);
    throw new Error(`Meta API error: ${response.status}`);
  }

  console.log('[OUTBOUND] ✅ Message sent via Meta:', responseData.messages?.[0]?.id);
  
  return {
    success: true,
    messageId: responseData.messages?.[0]?.id
  };
}

// conversationId can be null (conversation created after send)
export async function sendAutoLinksMessage(params) {
  const { userPhone, messageText, conversationId, userId, jobId, requestId } = params;
  
  console.log('[OUTBOUND] 📤 Sending auto-links message');
  console.log(`[OUTBOUND]    To: ${userPhone}`);
  console.log(`[OUTBOUND]    ConversationId: ${conversationId || 'null'}`);
  console.log(`[OUTBOUND]    JobId: ${jobId || 'N/A'}`);
  console.log(`[OUTBOUND]    Provider: ${config.messagingProvider}`);
  console.log(`[OUTBOUND]    Dry-run: ${DRY_RUN_MODE}`);
  
  try {
    if (DRY_RUN_MODE) {
      console.log('[OUTBOUND] 🧪 DRY-RUN: Simulating message send');
      console.log(`[OUTBOUND]    Message length: ${messageText.length} chars`);
      console.log(`[OUTBOUND]    Message preview: ${messageText.substring(0, 100)}...`);
      
      let persistedMessageId = null;
      if (conversationId) {
        try {
          const messageDoc = await ConversationMessage.create({
            conversationId,
            direction: 'outbound',
            text: messageText,
            userId,
            agentId: null,
            source: 'worker',
            providerMessageId: `dry-run-${Date.now()}`,
            metadata: {
              jobId: jobId || null,
              requestId: requestId || null,
              provider: config.messagingProvider,
              dryRun: true,
            },
          });
          
          persistedMessageId = messageDoc._id.toString();
          console.log(`[OUTBOUND] ✅ DRY-RUN: Message persisted: ${persistedMessageId}`);
        } catch (err) {
          console.error(`[OUTBOUND] ⚠️  DRY-RUN: Failed to persist message: ${err.message}`);
        }
        
        try {
          await Conversation.findByIdAndUpdate(conversationId, {
            lastMessageAt: new Date(),
            lastMessagePreview: messageText.substring(0, 100),
            lastMessageDirection: 'outbound',
            lastOutboundAt: new Date(),
          });
          
          console.log(`[OUTBOUND] ✅ DRY-RUN: Conversation metadata updated`);
        } catch (err) {
          console.error(`[OUTBOUND] ⚠️  DRY-RUN: Failed to update conversation: ${err.message}`);
        }
      } else {
        console.log(`[OUTBOUND] ⏭️  DRY-RUN: Skipping persistence (conversationId is null)`);
      }
      
      return {
        success: true,
        messageId: `dry-run-${Date.now()}`,
        persistedMessageId,
        dryRun: true,
      };
    }
    
    const startTime = Date.now();
    
    let result;
    if (config.messagingProvider === 'twilio') {
      result = await sendViaTwilio(userPhone, messageText);
    } else {
      result = await sendViaMeta(userPhone, messageText);
    }
    
    const elapsedMs = Date.now() - startTime;
    
    if (!result.success) {
      console.error(`[OUTBOUND] ❌ Failed to send message: ${result.error}`);
      return {
        success: false,
        error: result.error,
      };
    }
    
    console.log(`[OUTBOUND] ✅ Message sent successfully (${elapsedMs}ms)`);
    console.log(`[OUTBOUND]    Provider Message ID: ${result.messageId || 'N/A'}`);
    
    let persistedMessageId = null;
    if (conversationId) {
      try {
        const messageDoc = await ConversationMessage.create({
          conversationId,
          direction: 'outbound',
          text: messageText,
          userId,
          agentId: null,
          source: 'worker',
          providerMessageId: result.messageId || null,
          metadata: {
            jobId: jobId || null,
            requestId: requestId || null,
            provider: config.messagingProvider,
          },
        });
        
        persistedMessageId = messageDoc._id.toString();
        console.log(`[OUTBOUND] ✅ Message persisted: ${persistedMessageId}`);
      } catch (err) {
        console.error(`[OUTBOUND] ⚠️  Failed to persist message: ${err.message}`);
      }
      
      try {
        await Conversation.findByIdAndUpdate(conversationId, {
          lastMessageAt: new Date(),
          lastMessagePreview: messageText.substring(0, 100),
          lastMessageDirection: 'outbound',
          lastOutboundAt: new Date(),
        });
        
        console.log(`[OUTBOUND] ✅ Conversation metadata updated`);
      } catch (err) {
        console.error(`[OUTBOUND] ⚠️  Failed to update conversation: ${err.message}`);
      }
    } else {
      console.log(`[OUTBOUND] ⏭️  Skipping persistence (conversationId is null)`);
    }
    
    return {
      success: true,
      messageId: result.messageId,
      persistedMessageId,
      dryRun: false,
    };
  } catch (err) {
    console.error(`[OUTBOUND] ❌ Exception sending message:`, err.message);
    return {
      success: false,
      error: err.message,
    };
  }
}

export async function checkAutoLinksSent(conversationId) {
  try {
    const conversation = await Conversation.findById(conversationId);
    
    if (!conversation) {
      return { sent: false };
    }
    
    const linksSentAt = conversation.automation?.linksSentAt;
    const linksJobId = conversation.automation?.linksJobId;
    
    if (linksSentAt) {
      return {
        sent: true,
        sentAt: linksSentAt,
        jobId: linksJobId,
      };
    }
    
    return { sent: false };
  } catch (err) {
    console.error(`[OUTBOUND] Error checking auto-links sent status:`, err.message);
    return { sent: false };
  }
}

export async function markAutoLinksSent(conversationId, jobId = null) {
  try {
    await Conversation.findByIdAndUpdate(conversationId, {
      'automation.linksSentAt': new Date(),
      'automation.linksJobId': jobId,
    });
    
    console.log(`[OUTBOUND] ✅ Marked auto-links as sent for conversation: ${conversationId}`);
    
    return { success: true };
  } catch (err) {
    console.error(`[OUTBOUND] ❌ Failed to mark auto-links as sent:`, err.message);
    return { success: false };
  }
}
