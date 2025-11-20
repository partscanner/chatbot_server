import { sendTextMessage } from '../services/whatsapp.service.js';

/**
 * Debug controller for testing WhatsApp message sending
 * WITHOUT relying on Meta webhook
 */

/**
 * POST /debug/whatsapp-test
 * Sends a test WhatsApp message to verify API connectivity
 * 
 * Request body:
 * {
 *   "to": "972501234567" // Optional, falls back to TEST_WHATSAPP_TO env var
 * }
 * 
 * Response:
 * Success (200):
 * {
 *   "success": true,
 *   "message": "Test WhatsApp message sent successfully",
 *   "messageId": "wamid.xxx",
 *   "to": "972501234567"
 * }
 * 
 * Error (400/500):
 * {
 *   "success": false,
 *   "error": "Error description"
 * }
 */
export async function sendTestWhatsAppMessage(req, res) {
  try {
    // Get destination number from request body or env var
    const destinationNumber = req.body.to || process.env.TEST_WHATSAPP_TO;
    
    if (!destinationNumber) {
      return res.status(400).json({
        success: false,
        error: 'Destination phone number is required. Provide "to" in request body or set TEST_WHATSAPP_TO environment variable.'
      });
    }

    // Validate phone number format (basic validation)
    const phoneRegex = /^\+?[1-9]\d{1,14}$/;
    if (!phoneRegex.test(destinationNumber)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid phone number format. Use E.164 format (e.g., 972501234567 or +972501234567)'
      });
    }

    console.log(`🧪 [DEBUG] Sending test WhatsApp message to: ${destinationNumber}`);

    // Use the same WhatsApp service that production uses
    // Send a simple test message with a direct text instead of using i18n
    const result = await sendTextMessage(
      destinationNumber,
      'debugTest', // messageKey - will be used by i18n if exists
      {},
      'en'
    );

    if (!result.success) {
      console.error(`🧪 [DEBUG] Failed to send test message:`, result.error);
      return res.status(500).json({
        success: false,
        error: result.error || 'Failed to send WhatsApp message'
      });
    }

    console.log(`🧪 [DEBUG] Test message sent successfully. Message ID: ${result.messageId}`);

    return res.status(200).json({
      success: true,
      message: 'Test WhatsApp message sent successfully',
      messageId: result.messageId,
      to: destinationNumber,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error(`🧪 [DEBUG] Unexpected error in sendTestWhatsAppMessage:`, error);
    
    return res.status(500).json({
      success: false,
      error: error.message || 'Internal server error'
    });
  }
}

