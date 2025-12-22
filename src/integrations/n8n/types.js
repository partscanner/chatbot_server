/**
 * n8n Integration Type Definitions
 * 
 * Provides JSDoc type definitions for n8n webhook requests and responses.
 */

/**
 * @typedef {Object} N8nSearchRequest
 * @property {Object} vehicle - Vehicle information
 * @property {string} vehicle.make - Vehicle manufacturer (e.g., "TOYOTA")
 * @property {string} vehicle.model - Vehicle model (e.g., "COROLLA")
 * @property {string} [vehicle.year] - Vehicle year (optional)
 * @property {string} part - Part description from user
 * @property {string} language - User language ('he' or 'en')
 * @property {Object} [metadata] - Optional metadata
 * @property {string} [metadata.requestId] - Request correlation ID
 * @property {string} [metadata.phone] - User phone number
 * @property {string} [metadata.plate] - Vehicle plate number
 */

/**
 * @typedef {Object} N8nSearchResultItem
 * @property {string} title - Product title
 * @property {string} url - Product URL
 * @property {string} [price] - Product price (optional)
 * @property {string} [source] - Source platform (e.g., "amazon", "ebay")
 * @property {number} [rank] - Result ranking (1-based, optional)
 */

/**
 * @typedef {Object} N8nSearchResponse
 * @property {boolean} success - Whether the search was successful
 * @property {N8nSearchResultItem[]} results - Search results (0-3 items)
 * @property {string} [errorCode] - Error code if success=false
 * @property {string} [errorMessage] - Human-readable error message
 * @property {Object} meta - Response metadata
 * @property {string} [meta.requestId] - Request correlation ID (if provided)
 * @property {number} meta.durationMs - Request duration in milliseconds
 * @property {number} meta.attempts - Number of attempts made (includes retries)
 */

/**
 * Error codes returned by n8n client
 * @enum {string}
 */
export const N8N_ERROR_CODES = {
  DISABLED: 'DISABLED',           // n8n is disabled in configuration
  TIMEOUT: 'TIMEOUT',             // Request timed out
  NETWORK: 'NETWORK',             // Network error (DNS, connection, etc.)
  INVALID_RESPONSE: 'INVALID_RESPONSE', // Response JSON is invalid or doesn't match schema
  N8N_ERROR: 'N8N_ERROR',         // n8n returned an error response
};

export default {
  N8N_ERROR_CODES,
};

