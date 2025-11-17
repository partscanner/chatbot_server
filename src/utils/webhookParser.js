import { VEHICLE_CHOICE_REUSE_ID, VEHICLE_CHOICE_CHANGE_ID } from '../constants/whatsappButtons.js';

export function parseWhatsAppWebhook(body) {
  const messages = [];

  try {
    if (!body || typeof body !== 'object') {
      console.warn('⚠️  Invalid webhook body: not an object');
      return messages;
    }

    if (body.object !== 'whatsapp_business_account') {
      console.warn('⚠️  Webhook object type is not whatsapp_business_account:', body.object);
      return messages;
    }

    const entries = body.entry;
    if (!Array.isArray(entries)) {
      console.warn('⚠️  Webhook entry is not an array');
      return messages;
    }

    for (const entry of entries) {
      const changes = entry.changes;
      if (!Array.isArray(changes)) {
        continue;
      }

      for (const change of changes) {
        if (change.field !== 'messages') {
          continue;
        }

        const value = change.value;
        if (!value || !value.messages) {
          continue;
        }

        const incomingMessages = value.messages;
        if (!Array.isArray(incomingMessages)) {
          continue;
        }

        for (const msg of incomingMessages) {
          if (msg.type === 'text' && msg.text && msg.text.body) {
            messages.push({
              messageId: msg.id,
              from: msg.from,
              timestamp: msg.timestamp,
              text: msg.text.body,
              type: 'text'
            });
          } else if (msg.type === 'interactive' && msg.interactive) {
            // Handle interactive button replies
            if (msg.interactive.type === 'button_reply' && msg.interactive.button_reply) {
              const buttonId = msg.interactive.button_reply.id;
              const buttonTitle = msg.interactive.button_reply.title;
              
              // Map button IDs to synthetic text ("1" or "2") for backward compatibility
              let syntheticText;
              if (buttonId === VEHICLE_CHOICE_REUSE_ID) {
                syntheticText = '1';
              } else if (buttonId === VEHICLE_CHOICE_CHANGE_ID) {
                syntheticText = '2';
              } else {
                // Unknown button, keep the title as text
                syntheticText = buttonTitle || 'UNKNOWN_BUTTON';
              }
              
              console.log(`🔘 Button reply: ${buttonTitle} (${buttonId}) → mapped to "${syntheticText}"`);
              
              messages.push({
                messageId: msg.id,
                from: msg.from,
                timestamp: msg.timestamp,
                text: syntheticText,
                type: 'text', // Map to 'text' for backward compatibility
                originalButtonId: buttonId,
                originalButtonTitle: buttonTitle
              });
            } else {
              console.log(`📩 Skipping interactive message type: ${msg.interactive?.type} (not supported yet)`);
            }
          } else if (msg.type === 'image' && msg.image) {
            messages.push({
              messageId: msg.id,
              from: msg.from,
              timestamp: msg.timestamp,
              imageId: msg.image.id,
              caption: msg.image.caption || '',
              mimeType: msg.image.mime_type,
              type: 'image'
            });
          } else {
            console.log(`📩 Skipping message type: ${msg.type} (not supported yet)`);
          }
        }
      }
    }
  } catch (error) {
    console.error('❌ Error parsing WhatsApp webhook:', error);
  }

  return messages;
}

export function isValidWebhookPayload(body) {
  return (
    body &&
    typeof body === 'object' &&
    body.object === 'whatsapp_business_account' &&
    Array.isArray(body.entry)
  );
}

