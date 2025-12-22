/**
 * n8n Integration Client
 * 
 * Provides a safe, failure-tolerant client for calling n8n webhook
 * to search for parts via Amazon/eBay SerpAPI + GPT ranking.
 * 
 * Key Features:
 * - Never throws uncaught exceptions (returns normalized error responses)
 * - Timeout support with AbortController
 * - Retry logic with exponential backoff
 * - Request correlation via requestId
 * - Schema-safe response parsing
 */

import config from '../../config/runtimeEnv.js';
import { N8N_ERROR_CODES } from './types.js';

/**
 * Search for parts using n8n automation
 * 
 * @param {import('./types.js').N8nSearchRequest} payload - Search request payload
 * @param {string} [requestId] - Optional request correlation ID
 * @returns {Promise<import('./types.js').N8nSearchResponse>} Normalized response
 */
export async function searchParts(payload, requestId = null) {
  const startTime = Date.now();
  let attempts = 0;
  
  // Check if n8n is disabled
  if (!config.n8n) {
    return {
      success: false,
      results: [],
      errorCode: N8N_ERROR_CODES.DISABLED,
      errorMessage: 'n8n integration is disabled',
      meta: {
        requestId: requestId || undefined,
        durationMs: Date.now() - startTime,
        attempts: 0,
      },
    };
  }
  
  const { webhookUrl, authToken, timeoutMs, retryCount, retryDelayMs } = config.n8n;
  
  // Attempt the request with retries
  for (let attempt = 0; attempt <= retryCount; attempt++) {
    attempts++;
    
    try {
      const result = await executeRequest(webhookUrl, authToken, payload, requestId, timeoutMs);
      
      // Success - return normalized response
      return {
        success: true,
        results: result.results || [],
        meta: {
          requestId: requestId || undefined,
          durationMs: Date.now() - startTime,
          attempts,
        },
      };
      
    } catch (error) {
      // If this was the last attempt, return error response
      if (attempt === retryCount) {
        return normalizeError(error, requestId, Date.now() - startTime, attempts);
      }
      
      // Wait before retrying (exponential backoff)
      const delay = retryDelayMs * Math.pow(2, attempt);
      console.log(`[N8N][attempt ${attempt + 1}/${retryCount + 1}] Request failed, retrying in ${delay}ms:`, error.message);
      await sleep(delay);
    }
  }
  
  // Should never reach here, but safety fallback
  return {
    success: false,
    results: [],
    errorCode: N8N_ERROR_CODES.NETWORK,
    errorMessage: 'Request failed after all retries',
    meta: {
      requestId: requestId || undefined,
      durationMs: Date.now() - startTime,
      attempts,
    },
  };
}

/**
 * Execute a single HTTP request to n8n webhook
 * 
 * @param {string} webhookUrl - n8n webhook URL
 * @param {string|null} authToken - Optional auth token
 * @param {Object} payload - Request payload
 * @param {string|null} requestId - Optional request ID
 * @param {number} timeoutMs - Timeout in milliseconds
 * @returns {Promise<Object>} Parsed response
 * @throws {Error} On timeout, network error, or invalid response
 */
async function executeRequest(webhookUrl, authToken, payload, requestId, timeoutMs) {
  // Create abort controller for timeout
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  
  try {
    // Build headers
    const headers = {
      'Content-Type': 'application/json',
    };
    
    if (requestId) {
      headers['X-Request-ID'] = requestId;
    }
    
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }
    
    // Make HTTP POST request
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    
    clearTimeout(timeoutId);
    
    // Extract response metadata
    const status = response.status;
    const contentType = response.headers.get('content-type') || 'unknown';
    
    // Get raw text first (for better error reporting)
    const rawText = await response.text();
    const bodyPrefix = rawText.substring(0, 200);
    
    console.log(`[N8N] Response metadata: status=${status}, content-type=${contentType}, bodyPrefix="${bodyPrefix}"`);
    
    // Check HTTP status
    if (!response.ok) {
      console.error(`[N8N] ❌ HTTP error ${status}: ${response.statusText}. Body: ${bodyPrefix}`);
      throw new Error(`n8n webhook returned HTTP ${status}: ${response.statusText}`);
    }
    
    // Sanitize and parse JSON
    let data;
    try {
      // Strip leading `=` if present (n8n workflow misconfiguration)
      let sanitizedText = rawText;
      if (sanitizedText.trim().startsWith('=')) {
        console.log(`[N8N] ⚠️  Response starts with '=' - stripping it`);
        sanitizedText = sanitizedText.trim().substring(1);
      }
      
      data = JSON.parse(sanitizedText);
    } catch (parseError) {
      console.error(`[N8N] ❌ JSON parse error: ${parseError.message}`);
      console.error(`[N8N] Raw text (first 500 chars): ${rawText.substring(0, 500)}`);
      throw new Error(`Invalid JSON response from n8n: ${parseError.message}`);
    }
    
    // Validate response schema
    validateN8nResponse(data);
    
    return data;
    
  } catch (error) {
    clearTimeout(timeoutId);
    
    // Distinguish abort/timeout from other errors
    if (error.name === 'AbortError') {
      throw new Error(`Request timed out after ${timeoutMs}ms`);
    }
    
    throw error;
  }
}

/**
 * Validate n8n response schema
 * 
 * @param {any} data - Response data to validate
 * @throws {Error} If validation fails
 */
function validateN8nResponse(data) {
  // Must be an object
  if (!data || typeof data !== 'object') {
    throw new Error('Response is not an object');
  }
  
  // If success field exists and is false, check for error
  if (data.success === false) {
    const errorMsg = data.error?.message || data.errorMessage || 'Unknown error from n8n';
    throw new Error(`n8n returned error: ${errorMsg}`);
  }
  
  // Results must be an array (can be empty)
  if (!Array.isArray(data.results)) {
    throw new Error('Response.results is not an array');
  }
  
  // Validate each result item has required fields
  for (const [index, item] of data.results.entries()) {
    if (!item || typeof item !== 'object') {
      throw new Error(`Result item ${index} is not an object`);
    }
    
    if (!item.title || typeof item.title !== 'string') {
      throw new Error(`Result item ${index} missing or invalid 'title'`);
    }
    
    if (!item.url || typeof item.url !== 'string') {
      throw new Error(`Result item ${index} missing or invalid 'url'`);
    }
    
    // Optional fields: price, source, rank (no validation needed)
  }
}

/**
 * Normalize error into standardized response format
 * 
 * @param {Error} error - Original error
 * @param {string|null} requestId - Request ID
 * @param {number} durationMs - Request duration
 * @param {number} attempts - Number of attempts made
 * @returns {import('./types.js').N8nSearchResponse} Normalized error response
 */
function normalizeError(error, requestId, durationMs, attempts) {
  let errorCode = N8N_ERROR_CODES.NETWORK;
  let errorMessage = error.message;
  
  // Classify error type
  if (error.message.includes('timed out')) {
    errorCode = N8N_ERROR_CODES.TIMEOUT;
  } else if (error.message.includes('Invalid JSON') || error.message.includes('not an object') || error.message.includes('not an array')) {
    errorCode = N8N_ERROR_CODES.INVALID_RESPONSE;
  } else if (error.message.includes('n8n returned error')) {
    errorCode = N8N_ERROR_CODES.N8N_ERROR;
  }
  
  return {
    success: false,
    results: [],
    errorCode,
    errorMessage,
    meta: {
      requestId: requestId || undefined,
      durationMs,
      attempts,
    },
  };
}

/**
 * Sleep for specified milliseconds
 * 
 * @param {number} ms - Milliseconds to sleep
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export default {
  searchParts,
};

