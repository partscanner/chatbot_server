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

// ============================================================================
// Trust Proxy Configuration
// ============================================================================
// CRITICAL: Must be set BEFORE any rate limiting middleware
// Render (and other reverse proxies) set X-Forwarded-For header
// express-rate-limit v8+ requires trust proxy to be enabled when this header is present
// Setting: 1 = trust first hop (Render's proxy)
// Impact: Enables req.ip to work correctly behind reverse proxy
app.set('trust proxy', 1);

// ============================================================================
// Phase 3/4: API_BASE_PATH Support
// ============================================================================
// Allows mounting all routes under a prefix (e.g., /dev, /staging)
// If not set, routes are mounted at root (backward compatible)
const basePath = config.apiBasePath || '';
const mountPath = (path) => basePath + path;

// Track route groups for boot banner
const routeGroups = {
  webhook: 0,
  auth: 0,
  agent: 0,
  admin: 0,
  studio: 0,
  debug: 0,
};

// Request logging - log all incoming requests for debugging
app.use((req, res, next) => {
  console.log(`[HTTP] ${req.method} ${req.path} Origin=${req.headers.origin || 'N/A'}`);
  next();
});

// CORS configuration - must be applied BEFORE routes
// Allows Agent Dashboard frontend to communicate with backend API
// The cors middleware automatically handles preflight OPTIONS requests
app.use(corsMiddleware);

// ============================================================================
// CRITICAL: Studio routes MUST be mounted BEFORE global body parsers
// ============================================================================
// Twilio Studio sometimes sends malformed JSON (raw newlines in body field).
// If express.json() runs first, it throws "SyntaxError: Bad control character"
// and the request never reaches our safe handler.
//
// By mounting Studio routes here, BEFORE express.json(), requests to
// /studio/bot-webhook bypass the global JSON parser entirely and use their
// own express.text() parser defined in studio.routes.js.
// ============================================================================
app.use(mountPath('/studio'), studioRoutes);
routeGroups.studio = 1;

// Global body parsers for all OTHER routes
// These run AFTER Studio routes, so /studio/* is not affected
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ============================================================================
// Health Endpoints
// ============================================================================

/**
 * GET /health (always at root, not affected by API_BASE_PATH)
 * Basic health check - always available
 */
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'chatbot-partscanner',
    version: '1.0.0',
    apiBasePath: basePath || '/',
  });
});

/**
 * GET /healthz (Phase 4: Production health check with connectivity tests)
 * Comprehensive health check - tests MongoDB and Redis connectivity
 * Returns 200 OK if all systems operational, 503 Service Unavailable if any check fails
 */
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
  
  // Check MongoDB connectivity
  try {
    if (mongoose.connection.readyState === 1) {
      // Connected - do a simple ping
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
  
  // Check Redis connectivity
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
  
  // Set overall status
  health.status = allHealthy ? 'healthy' : 'unhealthy';
  
  // Return 503 if any check failed, 200 if all ok
  const statusCode = allHealthy ? 200 : 503;
  res.status(statusCode).json(health);
});

/**
 * GET /health/env
 * Environment summary - DEV ONLY
 * Returns non-sensitive environment metadata for quick verification.
 * Blocked in production for security.
 */
app.get('/health/env', (req, res) => {
  // Only allow in development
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

// Also mount health at base path if set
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

// ============================================================================
// Application Routes
// ============================================================================

app.use(mountPath('/whatsapp'), whatsappRoutes);
routeGroups.webhook = 2; // GET verify + POST receive

// Alias for Twilio webhook (for backward compatibility)
// Twilio console expects: POST /webhooks/twilio/whatsapp
// But our main webhook is at: POST /whatsapp/webhook
// This alias redirects Twilio requests to the main webhook handler
app.use(mountPath('/webhooks/twilio/whatsapp'), whatsappRoutes);

// Agent authentication routes
app.use(mountPath('/auth'), authRoutes);
routeGroups.auth = 2; // login + refresh

// Agent dashboard API routes (protected by agentAuth middleware)
app.use(mountPath('/agent'), agentRoutes);
routeGroups.agent = 5; // conversations, messages, etc.

// Admin API routes (protected by adminAuth middleware)
app.use(mountPath('/admin/part-requests'), adminAuth, adminPartRequestsRoutes);
routeGroups.admin = 3;

// Admin Reports API (protected by adminAuth middleware)
app.use(mountPath('/admin/reports'), adminReportsRoutes);

// Human agent reply API (protected by adminAuth middleware)
app.use(mountPath('/api/human'), humanReplyRoutes);

// Debug routes (only available in development)
if (config.appEnv === 'development') {
  app.use(mountPath('/debug'), debugRoutes);
  routeGroups.debug = 2;
}

// ============================================================================
// Error Handling
// ============================================================================

app.use((req, res) => {
  // Enhanced 404 logging for Studio-related endpoints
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

// ============================================================================
// Phase 4: Boot Banner Export
// ============================================================================

/**
 * Log detailed boot banner with route information
 * Called from server.js after the app is configured
 */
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

/**
 * Get route configuration for testing
 */
export function getRouteConfig() {
  return {
    basePath,
    mountPath,
    routeGroups,
  };
}

export default app;
