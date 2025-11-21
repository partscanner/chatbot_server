/**
 * MessagingProvider - Abstract Base Class
 * 
 * This is the abstract interface that all messaging providers (Meta, Twilio, etc.)
 * must implement. It defines a common contract for webhook verification, message
 * parsing, and message sending across different WhatsApp API providers.
 * 
 * Provider implementations must extend this class and implement all abstract methods.
 * 
 * @abstract
 */
export class MessagingProvider {
  /**
   * Verify an incoming webhook request from the provider.
   * 
   * This method handles provider-specific webhook verification logic.
   * For Meta: Validates hub.mode, hub.verify_token, and hub.challenge parameters.
   * For Twilio: Validates HMAC-SHA256 signature in x-twilio-signature header.
   * 
   * @param {object} req - Express request object
   * @param {object} res - Express response object
   * @returns {boolean} - true if verification was handled by this method, false otherwise
   * @throws {Error} - If method is not implemented by subclass
   */
  verifyWebhook(req, res) {
    throw new Error('MessagingProvider.verifyWebhook() must be implemented by subclasses');
  }

  /**
   * Parse incoming webhook payload to internal normalized message format.
   * 
   * Converts provider-specific webhook payloads into a standardized internal format
   * that the conversation service can process uniformly regardless of provider.
   * 
   * @param {object} body - Webhook request body (provider-specific structure)
   * @returns {Array<object>} - Array of normalized message objects with structure:
   *   {
   *     messageId: string,    // Provider's unique message identifier
   *     from: string,         // Sender phone number (E.164 format, no prefix)
   *     timestamp: string,    // Message timestamp (Unix timestamp or ISO string)
   *     text: string,         // Message text content (for text messages)
   *     type: string,         // Message type: 'text', 'image', 'interactive', etc.
   *     // Optional fields based on message type:
   *     imageId: string,      // For image messages
   *     caption: string,      // For image captions
   *     mimeType: string,     // For media messages
   *     originalButtonId: string,     // For interactive button replies
   *     originalButtonTitle: string   // For interactive button replies
   *   }
   * @throws {Error} - If method is not implemented by subclass
   */
  parseWebhook(body) {
    throw new Error('MessagingProvider.parseWebhook() must be implemented by subclasses');
  }

  /**
   * Send a text message to a recipient.
   * 
   * Sends a localized text message using the i18n system. The actual message text
   * is resolved from the messageKey using the specified language.
   * 
   * @param {string} recipientPhone - Recipient phone number (E.164 format, may need normalization)
   * @param {string} messageKey - i18n message key (e.g., 'welcome', 'invalidPlate')
   * @param {object} params - Parameters for message template substitution (e.g., {plate: '1234567'})
   * @param {string} language - Language code ('he' or 'en')
   * @returns {Promise<{success: boolean, messageId?: string, data?: object, error?: string}>}
   *   - success: boolean - Whether the message was sent successfully
   *   - messageId: string - Provider's message ID (if success)
   *   - data: object - Full provider response data (if success)
   *   - error: string - Error message (if failure)
   * @throws {Error} - If method is not implemented by subclass
   */
  async sendTextMessage(recipientPhone, messageKey, params, language) {
    throw new Error('MessagingProvider.sendTextMessage() must be implemented by subclasses');
  }

  /**
   * Send a vehicle choice message (interactive or text-based).
   * 
   * For returning users with saved vehicles, presents options to reuse the saved
   * vehicle or change to a different one. Implementation may vary by provider:
   * - Meta: Sends interactive buttons
   * - Twilio: Falls back to text-based "Reply 1 or 2" instructions
   * 
   * @param {object} options - Message options
   * @param {string} options.to - Recipient phone number (E.164 format)
   * @param {string} options.lang - Language code ('he' or 'en')
   * @param {string} options.detailsBlock - Formatted vehicle details string
   * @returns {Promise<{success: boolean, messageId?: string, data?: object, bodyText?: string, error?: string}>}
   *   - success: boolean - Whether the message was sent successfully
   *   - messageId: string - Provider's message ID (if success)
   *   - data: object - Full provider response data (if success)
   *   - bodyText: string - Message body text for persistence (if success)
   *   - error: string - Error message (if failure)
   * @throws {Error} - If method is not implemented by subclass
   */
  async sendVehicleChoiceMessage(options) {
    throw new Error('MessagingProvider.sendVehicleChoiceMessage() must be implemented by subclasses');
  }

  /**
   * Mark a message as read (if supported by provider).
   * 
   * Sends a read receipt for the specified message. This is a UX enhancement
   * that may not be supported by all providers.
   * 
   * @param {string} messageId - Provider's message ID to mark as read
   * @returns {Promise<{success: boolean}>}
   *   - success: boolean - Whether the operation completed (returns true even if unsupported)
   * @throws {Error} - If method is not implemented by subclass
   */
  async markMessageAsRead(messageId) {
    throw new Error('MessagingProvider.markMessageAsRead() must be implemented by subclasses');
  }

  /**
   * Get the provider name for logging and identification.
   * 
   * Returns a human-readable name for this provider (e.g., 'Meta', 'Twilio')
   * used in log messages and debugging output.
   * 
   * @returns {string} - Provider name (e.g., 'Meta', 'Twilio')
   * @throws {Error} - If method is not implemented by subclass
   */
  getProviderName() {
    throw new Error('MessagingProvider.getProviderName() must be implemented by subclasses');
  }
}

export default MessagingProvider;

