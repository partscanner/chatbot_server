import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '../../.env') });

// Messaging provider selection (default to 'meta' for backward compatibility)
const messagingProvider = process.env.MESSAGING_PROVIDER || 'meta';

// Common required variables (needed regardless of provider)
const commonRequiredVars = [
  'MONGODB_URI',
  'GOV_API_BASE_URL',
  'GOV_RESOURCE_ID'
];

// Meta WhatsApp Cloud API specific variables
const metaRequiredVars = [
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'META_VERIFY_TOKEN'
];

// Twilio WhatsApp API specific variables
const twilioRequiredVars = [
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_WHATSAPP_NUMBER'
];

function validateEnv() {
  // Validate MESSAGING_PROVIDER value
  if (!['meta', 'twilio'].includes(messagingProvider)) {
    console.error('❌ Invalid MESSAGING_PROVIDER value:', messagingProvider);
    console.error('   Valid values are: "meta" or "twilio"');
    console.error('\nPlease check your .env file and set MESSAGING_PROVIDER correctly.');
    console.error('See .env.example for reference.\n');
    process.exit(1);
  }

  // Build list of required variables based on selected provider
  let requiredEnvVars = [...commonRequiredVars];
  
  if (messagingProvider === 'meta') {
    requiredEnvVars = [...requiredEnvVars, ...metaRequiredVars];
  } else if (messagingProvider === 'twilio') {
    requiredEnvVars = [...requiredEnvVars, ...twilioRequiredVars];
  }

  // Check for missing required variables
  const missing = requiredEnvVars.filter(varName => !process.env[varName]);
  
  if (missing.length > 0) {
    console.error(`❌ Missing required environment variables for provider "${messagingProvider}":`);
    missing.forEach(varName => console.error(`   - ${varName}`));
    console.error('\nPlease check your .env file and ensure all required variables are set.');
    console.error('See .env.example for reference.\n');
    process.exit(1);
  }

  console.log(`✅ Environment validated for messaging provider: ${messagingProvider}`);
}

validateEnv();

const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  
  // Messaging provider selection
  messagingProvider,
  
  mongodb: {
    uri: process.env.MONGODB_URI
  },
  
  // Meta WhatsApp Cloud API configuration
  whatsapp: {
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN,
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    verifyToken: process.env.META_VERIFY_TOKEN
  },
  
  // Twilio WhatsApp API configuration
  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID || null,
    authToken: process.env.TWILIO_AUTH_TOKEN || null,
    whatsappNumber: process.env.TWILIO_WHATSAPP_NUMBER || null
  },
  
  govApi: {
    baseUrl: process.env.GOV_API_BASE_URL,
    resourceId: process.env.GOV_RESOURCE_ID,
    resourceIdInactiveWithData: process.env.GOV_RESOURCE_ID_INACTIVE_WITH_DATA || null,
    timeoutMs: parseInt(process.env.GOV_API_TIMEOUT_MS || '10000', 10),
    retries: parseInt(process.env.GOV_API_RETRIES || '2', 10),
    baseDelayMs: parseInt(process.env.GOV_API_BASE_DELAY_MS || '1000', 10),
    enabled: process.env.GOV_API_ENABLED !== 'false'
  },
  smtp: {
    host: process.env.SMTP_HOST || 'localhost',
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || null,
    pass: process.env.SMTP_PASS || null
  },
  notifications: {
    channels: (process.env.NOTIFY_CHANNELS || 'email')
      .split(',')
      .map(c => c.trim())
      .filter(Boolean),
    emailTo: process.env.NOTIFY_EMAIL_TO || 'admin@partscanner.co.il',
    emailFrom: process.env.NOTIFY_EMAIL_FROM || 'no-reply@partscanner.co.il',
    whatsappInternalNumber: process.env.NOTIFY_WHATSAPP_INTERNAL_NUMBER || null
  },
  admin: {
    apiToken: process.env.ADMIN_API_TOKEN || null
  },
  session: {
    idleMinutes: parseInt(process.env.SESSION_IDLE_MINUTES || '60', 10),
    maxAgeHours: parseInt(process.env.SESSION_MAX_AGE_HOURS || '24', 10)
  },
  studio: {
    webhookSecret: process.env.STUDIO_WEBHOOK_SECRET || null
  },
  
  // Workflow settings
  workflow: {
    // Hours without customer response before marking conversation as 'no_answer'
    noAnswerHours: parseInt(process.env.NO_ANSWER_HOURS || '24', 10),
    // Interval in minutes for the no-answer check job
    noAnswerCheckIntervalMinutes: parseInt(process.env.NO_ANSWER_CHECK_INTERVAL_MINUTES || '10', 10)
  }
};

export default config;

