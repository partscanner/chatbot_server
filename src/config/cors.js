/**
 * CORS Configuration
 *
 * Configures Cross-Origin Resource Sharing for:
 * - Express REST API
 * - Socket.IO connections
 *
 * Required for Agent Dashboard frontend to communicate with backend.
 *
 * Configuration is loaded from runtimeEnv.js based on APP_ENV:
 * - APP_ENV=development → uses ALLOWED_ORIGINS_DEV
 * - APP_ENV=production → uses ALLOWED_ORIGINS_PROD
 */

import cors from 'cors';
import config from './runtimeEnv.js';

/**
 * Get allowed origins from config (already parsed from env)
 */
const allowedOrigins = config.cors.allowedOrigins;

// Log allowed origins on startup
console.log(
  `[CORS] AppEnv=${config.appEnv} | Allowed origins:`,
  allowedOrigins.length > 0 ? allowedOrigins : 'NONE - will block all origins with origin header'
);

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
  credentials: false,
};

export default {
  allowedOrigins,
  corsOptions,
  corsMiddleware,
  socketCorsConfig,
};
