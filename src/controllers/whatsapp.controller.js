import messagingProvider from '../config/whatsapp.js';
import { handleIncomingTextMessage } from '../services/conversation.service.js';

export async function verifyWebhook(req, res) {
  try {
    // Delegate to the messaging provider's verification logic
    const handled = messagingProvider.verifyWebhook(req, res);
    
    // If provider handled the request (sent response), we're done
    if (handled) {
      return;
    }
    
    // If provider didn't handle it, send a generic 403 response
    // This shouldn't normally happen for Meta, but provides a fallback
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

    // Parse webhook using the messaging provider
    const messages = messagingProvider.parseWebhook(body);

    // Always send 200 OK response immediately (webhook best practice)
    res.status(200).json({ status: 'received' });

    if (messages.length === 0) {
      console.log('📭 No actionable messages in webhook');
      return;
    }

    console.log(`📬 Processing ${messages.length} message(s)`);

    for (const message of messages) {
      try {
        console.log(`📨 Message from ${message.from}: ${message.type === 'text' ? message.text : '[' + message.type + ']'}`);

        // Mark message as read using the provider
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

