import config from './env.js';

const GRAPH_API_VERSION = 'v21.0';
const GRAPH_API_BASE_URL = 'https://graph.facebook.com';

const whatsappConfig = {
  graphApiBaseUrl: GRAPH_API_BASE_URL,
  graphApiVersion: GRAPH_API_VERSION,
  phoneNumberId: config.whatsapp.phoneNumberId,
  accessToken: config.whatsapp.accessToken,
  verifyToken: config.whatsapp.verifyToken,
  
  getMessagesUrl() {
    return `${this.graphApiBaseUrl}/${this.graphApiVersion}/${this.phoneNumberId}/messages`;
  }
};

if (!whatsappConfig.phoneNumberId) {
  console.error('❌ WHATSAPP_PHONE_NUMBER_ID is not configured');
  throw new Error('Missing WHATSAPP_PHONE_NUMBER_ID in environment configuration');
}

if (!whatsappConfig.accessToken) {
  console.error('❌ WHATSAPP_ACCESS_TOKEN is not configured');
  throw new Error('Missing WHATSAPP_ACCESS_TOKEN in environment configuration');
}

if (!whatsappConfig.verifyToken) {
  console.warn('⚠️  META_VERIFY_TOKEN is not configured - webhook verification will fail');
}

console.log('✅ WhatsApp configuration loaded');
console.log(`   Phone Number ID: ${whatsappConfig.phoneNumberId.substring(0, 8)}...`);
console.log(`   API Version: ${whatsappConfig.graphApiVersion}`);

export default whatsappConfig;

