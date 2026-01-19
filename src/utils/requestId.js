/**
 * Request ID Utilities
 * 
 * Provides request correlation ID generation and extraction for end-to-end tracing.
 * Used to trace a single inbound request across controller → service → handoff → socket.
 * 
 * Two types of IDs:
 * 1. Request IDs (UUIDv4) - for internal correlation
 * 2. Panel Request IDs (crypto-random, URL-safe) - for public panel URLs
 */

import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';

/**
 * Generate a unique request ID (UUIDv4)
 * @returns {string} UUIDv4 string
 */
export function generateRequestId() {
  return uuidv4();
}

/**
 * Generate a secure, URL-safe panel request ID
 * 
 * Uses crypto.randomBytes for cryptographic randomness.
 * Format: "req-" + 22 base64url characters
 * 
 * Security analysis:
 * - 16 random bytes = 128 bits of entropy
 * - Base64url encoding produces 22 characters (no padding)
 * - At 1000 requests/sec, collision probability is negligible (<10^-20 per year)
 * - Safe for public URLs (no guessing attacks feasible)
 * 
 * Example: "req-X3kR9mP4qL2wN8vB5tZ7Yp"
 * 
 * @returns {string} Secure panel request ID
 */
export function generatePanelRequestId() {
  // Generate 16 random bytes (128 bits of entropy)
  const randomBytes = crypto.randomBytes(16);
  
  // Convert to base64url (URL-safe: no +, /, =)
  // 16 bytes → 24 base64 chars → 22 chars after removing padding
  const base64url = randomBytes
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
  
  return `req-${base64url}`;
}

/**
 * Extract short ID for logging (first 8 chars)
 * Safe for log prefixes without cluttering output
 * @param {string} id - Full request ID
 * @returns {string} First 8 characters
 */
export function shortId(id) {
  if (!id || typeof id !== 'string') {
    return '????????';
  }
  return id.substring(0, 8);
}

/**
 * Get request ID from request headers or generate a new one
 * Checks for X-Request-ID header (case-insensitive)
 * @param {object} req - Express request object
 * @returns {string} Request ID (existing or newly generated)
 */
export function getOrCreateRequestId(req) {
  // Check for existing request ID in headers (case-insensitive)
  const existingId = req.headers['x-request-id'] || req.headers['X-Request-ID'];
  
  if (existingId && typeof existingId === 'string' && existingId.trim().length > 0) {
    return existingId.trim();
  }
  
  // Generate new request ID if not provided
  return generateRequestId();
}

/**
 * Validate if a string is a valid UUIDv4
 * @param {string} id - Request ID to validate
 * @returns {boolean} True if valid UUIDv4 format
 */
export function isValidRequestId(id) {
  if (!id || typeof id !== 'string') {
    return false;
  }
  
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(id);
}

export default {
  generateRequestId,
  generatePanelRequestId,
  shortId,
  getOrCreateRequestId,
  isValidRequestId
};

