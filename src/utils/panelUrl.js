/**
 * Panel URL Builder
 * 
 * Phase 2: Helper to build panel URLs for auto-links requests
 * 
 * CRITICAL SAFETY: This module prevents localhost/private IP URLs from reaching customers.
 * If panel URL is not configured or unsafe, returns empty string (message sent without tracking link).
 * 
 * Usage:
 *   import { buildPanelUrl } from './utils/panelUrl.js';
 *   
 *   const url = buildPanelUrl(requestId);
 *   if (url) {
 *     // Safe to include in customer message
 *   }
 */

import config from '../config/runtimeEnv.js';

/**
 * Check if a URL is localhost or private IP
 * @param {string} url - URL to check
 * @returns {boolean} True if URL is unsafe for customers
 */
function isUnsafeUrl(url) {
  if (!url) return true;
  
  const lowerUrl = url.toLowerCase();
  
  // Check for localhost variations
  if (lowerUrl.includes('localhost')) return true;
  if (lowerUrl.includes('127.0.0.1')) return true;
  if (lowerUrl.includes('0.0.0.0')) return true;
  
  // Check for private IP ranges
  if (lowerUrl.match(/192\.168\.\d+\.\d+/)) return true;
  if (lowerUrl.match(/10\.\d+\.\d+\.\d+/)) return true;
  if (lowerUrl.match(/172\.(1[6-9]|2\d|3[01])\.\d+\.\d+/)) return true;
  
  // Check for development ports (common indicators of dev environment)
  if (url.match(/:\d{4}\//) && (url.includes(':3000') || url.includes(':4000'))) return true;
  
  return false;
}

/**
 * Build panel URL for a given requestId with safety validation
 * 
 * SAFETY GUARANTEE: This function will NEVER return localhost/private URLs.
 * If base URL is unsafe or not configured, returns empty string.
 * 
 * @param {string} requestId - The request ID (e.g., "req-X3kR9mP4qL2wN8vB5tZ7Yp")
 * @returns {string} The complete panel URL, or empty string if panel not configured/unsafe
 */
export function buildPanelUrl(requestId) {
  if (!requestId) {
    return '';
  }
  
  const baseUrl = config.panel?.baseUrl;
  
  if (!baseUrl) {
    console.warn(`[PANEL] Panel base URL not configured - cannot build panel URL for ${requestId}`);
    return '';
  }
  
  // CRITICAL SAFETY CHECK: Never return localhost/private URLs
  if (isUnsafeUrl(baseUrl)) {
    console.error(`[PANEL] ❌ BLOCKED unsafe panel URL: ${baseUrl}`);
    console.error(`[PANEL]    This would have been sent to customer! Configure PANEL_BASE_URL_${config.isProd ? 'PROD' : 'DEV'} with public URL.`);
    return '';
  }
  
  // Remove trailing slash from baseUrl if present
  const normalizedBase = baseUrl.replace(/\/$/, '');
  
  const fullUrl = `${normalizedBase}/requests/${requestId}`;
  
  // Final validation: double-check the constructed URL
  if (isUnsafeUrl(fullUrl)) {
    console.error(`[PANEL] ❌ BLOCKED unsafe constructed URL: ${fullUrl}`);
    return '';
  }
  
  return fullUrl;
}

/**
 * Check if panel is configured with a safe URL
 * 
 * @returns {boolean}
 */
export function isPanelConfigured() {
  const baseUrl = config.panel?.baseUrl;
  return !!(baseUrl && !isUnsafeUrl(baseUrl));
}

export default {
  buildPanelUrl,
  isPanelConfigured,
};

