/**
 * Request ID Utilities
 * 
 * Provides request correlation ID generation and extraction for end-to-end tracing.
 * Used to trace a single inbound request across controller → service → handoff → socket.
 */

import { v4 as uuidv4 } from 'uuid';

/**
 * Generate a unique request ID (UUIDv4)
 * @returns {string} UUIDv4 string
 */
export function generateRequestId() {
  return uuidv4();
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
  shortId,
  getOrCreateRequestId,
  isValidRequestId
};

