import express from 'express';
import whatsappRoutes from './routes/whatsapp.routes.js';
import adminPartRequestsRoutes from './routes/admin.partRequests.routes.js';
import adminReportsRoutes from './routes/admin.reports.routes.js';
import humanReplyRoutes from './routes/human.reply.routes.js';
import debugRoutes from './routes/debug.routes.js';
import studioRoutes from './routes/studio.routes.js';
import authRoutes from './routes/auth.routes.js';
import agentRoutes from './routes/agent.routes.js';
import { adminAuth } from './middleware/adminAuth.js';
import config, { getEnvSummary, getDbNameFromUri } from './config/runtimeEnv.js';
import { corsMiddleware } from './config/cors.js';
import mongoose from 'mongoose';
import { getRedisClient } from './infrastructure/redis/client.js';

const app = express();

// Must be before rate limiting for express-rate-limit v8+ to read X-Forwarded-For
app.set('trust proxy', 1);

const basePath = config.apiBasePath || '';
const mountPath = (path) => basePath + path;

const routeGroups = {
  webhook: 0,
  auth: 0,
  agent: 0,
  admin: 0,
  studio: 0,
  debug: 0,
};

app.use((req, res, next) => {
  console.log(`[HTTP] ${req.method} ${req.path} Origin=${req.headers.origin || 'N/A'}`);
  next();
});

app.use(corsMiddleware);

// Studio routes MUST be before express.json()
// Twilio Studio sends malformed JSON (raw newlines), would crash global parser
app.use(mountPath('/studio'), studioRoutes);
routeGroups.studio = 1;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'chatbot-partscanner',
    version: '1.0.0',
    apiBasePath: basePath || '/',
  });
});

app.get('/healthz', async (req, res) => {
  const health = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'chatbot-partscanner-web',
    environment: config.appEnv,
    checks: {
      process: 'ok',
      mongodb: 'checking',
      redis: 'checking'
    }
  };
  
  let allHealthy = true;
  
  try {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.admin().ping();
      health.checks.mongodb = 'ok';
    } else {
      health.checks.mongodb = 'disconnected';
      allHealthy = false;
    }
  } catch (err) {
    health.checks.mongodb = `error: ${err.message}`;
    allHealthy = false;
  }
  
  try {
    const redis = getRedisClient();
    const pong = await redis.ping();
    if (pong === 'PONG') {
      health.checks.redis = 'ok';
    } else {
      health.checks.redis = `unexpected response: ${pong}`;
      allHealthy = false;
    }
  } catch (err) {
    health.checks.redis = `error: ${err.message}`;
    allHealthy = false;
  }
  
  health.status = allHealthy ? 'healthy' : 'unhealthy';
  const statusCode = allHealthy ? 200 : 503;
  res.status(statusCode).json(health);
});

app.get('/health/env', (req, res) => {
  if (config.appEnv !== 'development') {
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Environment summary is only available in development',
    });
  }

  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    environment: getEnvSummary(),
  });
});

if (basePath) {
  app.get(mountPath('/health'), (req, res) => {
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      service: 'chatbot-partscanner',
      version: '1.0.0',
      apiBasePath: basePath,
    });
  });
}

app.use(mountPath('/whatsapp'), whatsappRoutes);
routeGroups.webhook = 2;

app.use(mountPath('/webhooks/twilio/whatsapp'), whatsappRoutes);

app.use(mountPath('/auth'), authRoutes);
routeGroups.auth = 2;

app.use(mountPath('/agent'), agentRoutes);
routeGroups.agent = 5;

app.use(mountPath('/admin/part-requests'), adminAuth, adminPartRequestsRoutes);
routeGroups.admin = 3;

app.use(mountPath('/admin/reports'), adminReportsRoutes);
app.use(mountPath('/api/human'), humanReplyRoutes);

if (config.appEnv === 'development') {
  app.use(mountPath('/debug'), debugRoutes);
  routeGroups.debug = 2;
}

app.use((req, res) => {
  if (req.path.includes('studio') || req.path.includes('webhook')) {
    console.warn(`⚠️  [404] Studio/Webhook endpoint not found: ${req.method} ${req.path}`);
    console.warn(`[404] Possible fixes:`);
    console.warn(`[404]   - If calling Studio webhook, use: ${basePath || ''}/studio/bot-webhook`);
    console.warn(`[404]   - If calling WhatsApp webhook, use: ${basePath || ''}/whatsapp/webhook`);
    console.warn(`[404]   - API_BASE_PATH is set to: "${basePath || '(root)'}"`);
  }
  
  res.status(404).json({
    error: 'Not Found',
    message: `Cannot ${req.method} ${req.path}`,
    hint: basePath ? `API is mounted at: ${basePath}` : 'API is mounted at root',
  });
});

app.use((err, req, res, next) => {
  console.error('❌ Unhandled error:', err);
  res.status(500).json({
    error: 'Internal Server Error',
    message: config.appEnv === 'development' ? err.message : 'Something went wrong',
  });
});

export function logAppBootBanner() {
  const dbName = getDbNameFromUri(config.mongodbUri);
  const basePathDisplay = basePath || '<root>';
  const totalRoutes = Object.values(routeGroups).reduce((a, b) => a + b, 0);

  console.log('');
  console.log('╔══════════════════════════════════════════════════════════════════╗');
  console.log('║                   CHATBOT PART SCANNER API                        ║');
  console.log('╟──────────────────────────────────────────────────────────────────╢');
  console.log(`║  AppEnv:       ${config.appEnv.padEnd(50)}║`);
  console.log(`║  NodeEnv:      ${config.nodeEnv.padEnd(50)}║`);
  console.log(`║  Database:     ${dbName.padEnd(50)}║`);
  console.log(`║  Provider:     ${config.messagingProvider.padEnd(50)}║`);
  console.log(`║  API_BASE_PATH:${basePathDisplay.padEnd(50)}║`);
  console.log('╟──────────────────────────────────────────────────────────────────╢');
  console.log(`║  Routes:       ${String(totalRoutes).padEnd(50)}║`);
  const groupsSummary = Object.entries(routeGroups)
    .filter(([, count]) => count > 0)
    .map(([name, count]) => `${name}:${count}`)
    .join(', ');
  console.log(`║                ${groupsSummary.padEnd(50)}║`);
  console.log('╚══════════════════════════════════════════════════════════════════╝');
  console.log('');
}

export function getRouteConfig() {
  return {
    basePath,
    mountPath,
    routeGroups,
  };
}

export default app;
