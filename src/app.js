import express from 'express';
import whatsappRoutes from './routes/whatsapp.routes.js';
import adminPartRequestsRoutes from './routes/admin.partRequests.routes.js';
import debugRoutes from './routes/debug.routes.js';
import { adminAuth } from './middleware/adminAuth.js';
import config from './config/env.js';

const app = express();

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

// Admin API routes (protected by adminAuth middleware)
app.use('/admin/part-requests', adminAuth, adminPartRequestsRoutes);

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

