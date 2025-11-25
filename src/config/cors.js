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
 * - ALLOWED_ORIGINS: Comma-separated list of allowed origins
 *   Example: "https://agent-panel-part-scanner-bot.vercel.app,http://localhost:5173"
 */

import cors from 'cors';

/**
 * Parse allowed origins from environment variable
 * @returns {string[]} Array of allowed origin URLs
 */
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

// Log allowed origins on startup
console.log('[CORS] Allowed origins from env:', allowedOrigins.length > 0 ? allowedOrigins : 'NONE - will block all origins with origin header');

/**
 * CORS configuration for Express middleware
 */
export const corsOptions = {
  origin(origin, callback) {
    // Allow tools like Postman or curl (no Origin header)
    if (!origin) {
      console.log('[CORS] No origin header, allowing request');
      return callback(null, true);
    }

    if (allowedOrigins.includes(origin)) {
      console.log('[CORS] Allowed origin:', origin);
      return callback(null, true);
    }

    console.warn('[CORS] Blocked origin:', origin);
    return callback(new Error('Not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: false,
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
  origin: allowedOrigins.length > 0 ? allowedOrigins : false,
  methods: ['GET', 'POST'],
  credentials: false
};

export default {
  allowedOrigins,
  corsOptions,
  corsMiddleware,
  socketCorsConfig
};

