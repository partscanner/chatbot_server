/**
 * CORS Configuration
 * 
 * Configures Cross-Origin Resource Sharing for:
 * - Express REST API
 * - Socket.IO connections
 * 
 * Required for Agent Dashboard frontend to communicate with backend.
 * 
 * Environment Variables:
 * - CORS_ALLOWED_ORIGINS: Comma-separated list of allowed origins
 *   Example: "http://localhost:5173,http://localhost:3001,https://your-production-domain.com"
 */

import cors from 'cors';

/**
 * Parse and validate allowed origins from environment variable
 * @returns {string[]} Array of allowed origin URLs
 */
function parseAllowedOrigins() {
  const originsEnv = process.env.CORS_ALLOWED_ORIGINS || '';
  
  // Split by comma and trim whitespace
  const origins = originsEnv
    .split(',')
    .map(origin => origin.trim())
    .filter(origin => origin.length > 0);

  if (origins.length === 0) {
    console.warn('⚠️  CORS_ALLOWED_ORIGINS not configured - using permissive defaults for development');
    console.warn('⚠️  For production, set CORS_ALLOWED_ORIGINS in your .env file');
    
    // In development, allow common frontend dev ports
    if (process.env.NODE_ENV === 'development') {
      return ['http://localhost:5173', 'http://localhost:3000', 'http://localhost:3001'];
    }
    
    // In production without config, only allow same-origin
    return [];
  }

  console.log(`🔒 CORS allowed origins: ${origins.join(', ')}`);
  return origins;
}

// Parse allowed origins once at startup
export const allowedOrigins = parseAllowedOrigins();

/**
 * CORS configuration for Express middleware
 */
export const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (like mobile apps, Postman, curl, server-to-server)
    if (!origin) {
      return callback(null, true);
    }

    // Check if origin is in allowed list
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    // Reject with CORS error
    console.warn(`🚫 CORS blocked request from unauthorized origin: ${origin}`);
    callback(new Error(`Origin ${origin} not allowed by CORS policy`));
  },
  credentials: true, // Allow cookies and Authorization headers
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Admin-Token', 'X-Studio-Secret'],
  exposedHeaders: ['Content-Length', 'Content-Type'],
  maxAge: 86400 // Cache preflight request for 24 hours
};

/**
 * Express CORS middleware configured with our options
 */
export const corsMiddleware = cors(corsOptions);

/**
 * Socket.IO CORS configuration
 * Uses the same allowed origins as Express
 */
export const socketCorsConfig = {
  origin: allowedOrigins.length > 0 ? allowedOrigins : true,
  methods: ['GET', 'POST'],
  credentials: true
};

export default {
  allowedOrigins,
  corsOptions,
  corsMiddleware,
  socketCorsConfig
};

