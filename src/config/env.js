import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '../../.env') });

const requiredEnvVars = [
  'MONGODB_URI',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'META_VERIFY_TOKEN',
  'GOV_API_BASE_URL',
  'GOV_RESOURCE_ID'
];

function validateEnv() {
  const missing = requiredEnvVars.filter(varName => !process.env[varName]);
  
  if (missing.length > 0) {
    console.error('❌ Missing required environment variables:');
    missing.forEach(varName => console.error(`   - ${varName}`));
    console.error('\nPlease check your .env file and ensure all required variables are set.');
    console.error('See .env.example for reference.\n');
    process.exit(1);
  }
}

validateEnv();

const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodb: {
    uri: process.env.MONGODB_URI
  },
  whatsapp: {
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN,
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    verifyToken: process.env.META_VERIFY_TOKEN
  },
  govApi: {
    baseUrl: process.env.GOV_API_BASE_URL,
    resourceId: process.env.GOV_RESOURCE_ID,
    resourceIdInactiveWithData: process.env.GOV_RESOURCE_ID_INACTIVE_WITH_DATA || null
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
  }
};

export default config;

