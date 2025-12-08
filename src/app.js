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
import config from './config/env.js';
import { corsMiddleware } from './config/cors.js';

const app = express();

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
app.use('/studio', studioRoutes);
console.log('🎭 Twilio Studio integration enabled at /studio/* (before global JSON parser)');

// Global body parsers for all OTHER routes
// These run AFTER Studio routes, so /studio/* is not affected
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'chatbot-partscanner',
    version: '1.0.0'
  });
});

app.use('/whatsapp', whatsappRoutes);

// Alias for Twilio webhook (for backward compatibility)
// Twilio console expects: POST /webhooks/twilio/whatsapp
// But our main webhook is at: POST /whatsapp/webhook
// This alias redirects Twilio requests to the main webhook handler
app.use('/webhooks/twilio/whatsapp', whatsappRoutes);

// Agent authentication routes
app.use('/auth', authRoutes);
console.log('🔐 Agent auth enabled at /auth/*');

// Agent dashboard API routes (protected by agentAuth middleware)
app.use('/agent', agentRoutes);
console.log('👥 Agent dashboard API enabled at /agent/*');

// Admin API routes (protected by adminAuth middleware)
app.use('/admin/part-requests', adminAuth, adminPartRequestsRoutes);

// Admin Reports API (protected by adminAuth middleware)
app.use('/admin/reports', adminReportsRoutes);
console.log('📊 Admin reports API enabled at /admin/reports/*');

// Human agent reply API (protected by adminAuth middleware)
app.use('/api/human', humanReplyRoutes);
console.log('🤝 Human reply API enabled at /api/human/*');

// Debug routes (only available in development)
if (config.nodeEnv === 'development') {
  app.use('/debug', debugRoutes);
  console.log('🧪 Debug routes enabled at /debug/*');
}

app.use((req, res) => {
  res.status(404).json({
    error: 'Not Found',
    message: `Cannot ${req.method} ${req.path}`
  });
});

app.use((err, req, res, next) => {
  console.error('❌ Unhandled error:', err);
  res.status(500).json({
    error: 'Internal Server Error',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong'
  });
});

export default app;

