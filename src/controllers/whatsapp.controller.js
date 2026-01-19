import messagingProvider from '../config/whatsapp.js';
import { handleIncomingTextMessage } from '../services/conversation.service.js';

export async function verifyWebhook(req, res) {
  try {
    const handled = messagingProvider.verifyWebhook(req, res);
    
    if (handled) {
      return;
    }
    
    console.warn('⚠️  Webhook verification not handled by provider');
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
    const messages = messagingProvider.parseWebhook(body);

    // Always respond immediately per webhook best practice
    res.status(200).json({ status: 'received' });

    if (messages.length === 0) {
      console.log('📭 No actionable messages in webhook');
      return;
    }

    console.log(`📬 Processing ${messages.length} message(s)`);

    for (const message of messages) {
      try {
        console.log(`📨 Message from ${message.from}: ${message.type === 'text' ? message.text : '[' + message.type + ']'}`);

        await messagingProvider.markMessageAsRead(message.messageId);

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
