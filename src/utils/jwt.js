import jwt from 'jsonwebtoken';
import config from '../config/runtimeEnv.js';

/**
 * JWT Utilities for Agent Authentication
 *
 * Provides token generation and verification for agent dashboard auth.
 *
 * Configuration is loaded from runtimeEnv.js based on APP_ENV:
 * - APP_ENV=development → uses JWT_SECRET_DEV
 * - APP_ENV=production → uses JWT_SECRET_PROD
 *
 * NO FALLBACK SECRET: If JWT_SECRET is missing, startup fails.
 */

// Get JWT configuration from runtimeEnv (already validated)
const JWT_SECRET = config.jwt.secret;
const JWT_EXPIRES_IN = config.jwt.expiresIn;

/**
 * Generate a JWT token for an agent
 * @param {object} payload - Token payload { agentId, email, role }
 * @returns {string} Signed JWT token
 */
export function generateToken(payload) {
  try {
    return jwt.sign(payload, JWT_SECRET, {
      expiresIn: JWT_EXPIRES_IN,
    });
  } catch (error) {
    console.error('[JWT] Error generating token:', error);
    throw new Error('Failed to generate authentication token');
  }
}

/**
 * Verify and decode a JWT token
 * @param {string} token - JWT token to verify
 * @returns {object|null} Decoded payload or null if invalid
 */
export function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      console.log('[JWT] Token expired');
    } else if (error.name === 'JsonWebTokenError') {
      console.log('[JWT] Invalid token');
    } else {
      console.error('[JWT] Error verifying token:', error);
    }
    return null;
  }
}

/**
 * Extract token from Authorization header
 * @param {string} authHeader - Authorization header value
 * @returns {string|null} Token or null
 */
export function extractTokenFromHeader(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  return authHeader.substring(7); // Remove 'Bearer ' prefix
}

export default {
  generateToken,
  verifyToken,
  extractTokenFromHeader,
};
