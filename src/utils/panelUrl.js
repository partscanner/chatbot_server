/**
 * Panel URL Builder
 * 
 * Phase 2: Helper to build panel URLs for auto-links requests
 * 
 * Usage:
 *   import { buildPanelUrl } from './utils/panelUrl.js';
 *   
 *   const url = buildPanelUrl(requestId);
 *   // → "https://panel.example.com/requests/req-XXX..."
 */

import config from '../config/runtimeEnv.js';

/**
 * Build panel URL for a given requestId
 * 
 * @param {string} requestId - The request ID (e.g., "req-X3kR9mP4qL2wN8vB5tZ7Yp")
 * @returns {string} The complete panel URL, or empty string if panel not configured
 */
export function buildPanelUrl(requestId) {
  if (!requestId) {
    return '';
  }
  
  const baseUrl = config.panel?.baseUrl;
  
  if (!baseUrl) {
    console.warn('[PANEL] Panel base URL not configured - cannot build panel URL');
    return '';
  }
  
  // Remove trailing slash from baseUrl if present
  const normalizedBase = baseUrl.replace(/\/$/, '');
  
  return `${normalizedBase}/requests/${requestId}`;
}

/**
 * Check if panel is configured
 * 
 * @returns {boolean}
 */
export function isPanelConfigured() {
  return !!(config.panel?.baseUrl);
}

export default {
  buildPanelUrl,
  isPanelConfigured,
};

