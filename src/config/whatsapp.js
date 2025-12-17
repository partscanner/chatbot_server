/**
 * WhatsApp Configuration & Provider Factory
 *
 * This file implements the provider factory pattern for messaging providers.
 *
 * CURRENT STATE (Phase 3 Step 3):
 * - MetaProvider wraps existing Meta WhatsApp Cloud API logic
 * - TwilioProvider implements Twilio WhatsApp API
 * - getMessagingProvider() factory returns appropriate provider based on config.messagingProvider
 * - Default provider is 'meta' for backward compatibility
 * - Old whatsappConfig export kept temporarily for legacy code (DEPRECATED)
 *
 * Configuration is loaded from runtimeEnv.js based on APP_ENV:
 * - APP_ENV=development → uses *_DEV variables
 * - APP_ENV=production → uses *_PROD variables
 *
 * FUTURE CLEANUP (Phase 3 Step 9+):
 * - Remove deprecated whatsappConfig export once all code migrated to use provider
 * - Remove old whatsapp.service.js and webhookParser.js files
 */

import config from './runtimeEnv.js';
import { MetaProvider } from '../providers/MetaProvider.js';
import { TwilioProvider } from '../providers/TwilioProvider.js';

// Provider singleton instances (created once, reused for all requests)
let metaProviderInstance = null;
let twilioProviderInstance = null;

/**
 * Get the messaging provider instance based on configuration
 *
 * @returns {MessagingProvider} - The configured messaging provider (Meta or Twilio)
 * @throws {Error} - If provider is unknown or not configured
 */
export function getMessagingProvider() {
  const providerName = config.messagingProvider || 'meta';

  switch (providerName) {
    case 'meta':
      if (!metaProviderInstance) {
        console.log(`📱 Initializing Meta WhatsApp Cloud API provider (APP_ENV=${config.appEnv})...`);
        metaProviderInstance = new MetaProvider();
        console.log(`✅ ${metaProviderInstance.getProviderName()} provider initialized`);
      }
      return metaProviderInstance;

    case 'twilio':
      if (!twilioProviderInstance) {
        console.log(`📱 Initializing Twilio WhatsApp API provider (APP_ENV=${config.appEnv})...`);
        twilioProviderInstance = new TwilioProvider();
        console.log(`✅ ${twilioProviderInstance.getProviderName()} provider initialized`);
      }
      return twilioProviderInstance;

    default:
      throw new Error(`Unknown messaging provider: ${providerName}. Valid options: 'meta', 'twilio'`);
  }
}

// Create and export the default provider instance
const messagingProvider = getMessagingProvider();

console.log(`🔌 Messaging provider: ${messagingProvider.getProviderName()}`);

// Export the provider instance as default export
export default messagingProvider;

// ============================================================================
// DEPRECATED EXPORTS - For backward compatibility during migration
// TODO: Remove these once all code is migrated to use the provider directly
// ============================================================================

const GRAPH_API_VERSION = 'v21.0';
const GRAPH_API_BASE_URL = 'https://graph.facebook.com';

/**
 * @deprecated Use the messagingProvider export instead
 * This config object is kept temporarily for backward compatibility
 * with code that hasn't been migrated to the provider pattern yet.
 */
export const whatsappConfig = {
  graphApiBaseUrl: GRAPH_API_BASE_URL,
  graphApiVersion: GRAPH_API_VERSION,
  phoneNumberId: config.whatsapp.phoneNumberId,
  accessToken: config.whatsapp.accessToken,
  verifyToken: config.whatsapp.verifyToken,

  getMessagesUrl() {
    return `${this.graphApiBaseUrl}/${this.graphApiVersion}/${this.phoneNumberId}/messages`;
  },
};
