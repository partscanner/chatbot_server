import whatsappConfig from '../config/whatsapp.js';
import { parseWhatsAppWebhook, isValidWebhookPayload } from '../utils/webhookParser.js';
import { markMessageAsRead } from '../services/whatsapp.service.js';
import { handleIncomingTextMessage } from '../services/conversation.service.js';

export async function verifyWebhook(req, res) {
  try {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    console.log('🔐 Webhook verification request received');
    console.log(`   Mode: ${mode}`);
    console.log(`   Token: ${token ? '***' : 'missing'}`);
    console.log(`   Challenge: ${challenge ? 'present' : 'missing'}`);

    if (mode === 'subscribe' && token === whatsappConfig.verifyToken) {
      console.log('✅ Webhook verification successful');
      return res.status(200).send(challenge);
    }

    console.warn('⚠️  Webhook verification failed: token mismatch or invalid mode');
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Webhook verification failed'
    });

  } catch (error) {
    console.error('❌ Error during webhook verification:', error);
    return res.status(500).json({
      error: 'Internal Server Error',
      message: 'Webhook verification error'
    });
  }
}

export async function handleWebhook(req, res) {
  try {
    const body = req.body;

    if (!isValidWebhookPayload(body)) {
      console.warn('⚠️  Invalid webhook payload received');
      return res.status(200).json({ status: 'ignored' });
    }

    res.status(200).json({ status: 'received' });

    const messages = parseWhatsAppWebhook(body);

    if (messages.length === 0) {
      console.log('📭 No actionable messages in webhook');
      return;
    }

    console.log(`📬 Processing ${messages.length} message(s)`);

    for (const message of messages) {
      try {
        console.log(`📨 Message from ${message.from}: ${message.type === 'text' ? message.text : '[' + message.type + ']'}`);

        await markMessageAsRead(message.messageId);

        if (message.type === 'text') {
          const result = await handleIncomingTextMessage({
            from: message.from,
            text: message.text,
            whatsappMessageId: message.messageId,
            rawPayload: message
          });
          
          console.log(`✅ Conversation: phone=${message.from}, session=${result.sessionId}, state=${result.state}`);
        } else {
          console.log(`⏭️  Skipping non-text message type: ${message.type}`);
        }

      } catch (error) {
        console.error(`❌ Error processing message ${message.messageId}:`, error.message);
      }
    }

  } catch (error) {
    console.error('❌ Error in webhook handler:', error);
  }
}

