import jwt from 'jsonwebtoken';

/**
 * JWT Utilities for Agent Authentication
 * 
 * Provides token generation and verification for agent dashboard auth.
 */

const JWT_SECRET = process.env.JWT_SECRET || 'fallback-secret-CHANGE-IN-PRODUCTION';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

/**
 * Generate a JWT token for an agent
 * @param {object} payload - Token payload { agentId, email, role }
 * @returns {string} Signed JWT token
 */
export function generateToken(payload) {
  try {
    return jwt.sign(payload, JWT_SECRET, {
      expiresIn: JWT_EXPIRES_IN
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
  extractTokenFromHeader
};

