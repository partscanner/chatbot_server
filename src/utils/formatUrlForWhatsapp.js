/**
 * URL Formatting Utilities for WhatsApp
 * 
 * Provides clean, readable URL display for WhatsApp messages without breaking clickability.
 * 
 * Phase 2 Patch: Added host-based canonicalization for eBay and Amazon URLs.
 */

/**
 * Format a URL for WhatsApp display with host-based canonicalization.
 * 
 * Strategy:
 * - eBay: Extract itemId → https://<original-host>/itm/<itemId>
 * - Amazon: Extract ASIN → https://<original-host>/dp/<ASIN>
 * - Fallback: Remove tracking parameters only
 * 
 * Pre-Phase 3 Fix: Preserve original hostname (amazon.de, ebay.co.uk, etc.)
 * 
 * @param {string} url - Full URL to format
 * @returns {string} Formatted URL that remains clickable
 */
export function formatUrlForWhatsapp(url) {
  if (!url || typeof url !== 'string') {
    return url;
  }
  
  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname.toLowerCase();
    
    // eBay canonicalization (preserve original host)
    if (hostname.includes('ebay.')) {
      const itemId = extractEbayItemId(urlObj);
      if (itemId) {
        return `${urlObj.protocol}//${urlObj.host}/itm/${itemId}`;
      }
    }
    
    // Amazon canonicalization (preserve original host)
    if (hostname.includes('amazon.')) {
      const asin = extractAmazonAsin(urlObj);
      if (asin) {
        return `${urlObj.protocol}//${urlObj.host}/dp/${asin}`;
      }
    }
    
    // Fallback: Remove tracking parameters only
    return cleanTrackingParams(urlObj);
    
  } catch (error) {
    // Invalid URL - return as-is
    return url;
  }
}

/**
 * Extract eBay item ID from URL.
 * 
 * Patterns:
 * - /itm/<itemId>
 * - /itm/<slug>/<itemId>
 * - ?item=<itemId>
 * 
 * @param {URL} urlObj - Parsed URL object
 * @returns {string|null} Item ID or null
 */
function extractEbayItemId(urlObj) {
  const pathname = urlObj.pathname;
  
  // Pattern: /itm/<itemId> or /itm/<slug>/<itemId>
  const itmMatch = pathname.match(/\/itm\/(?:[^\/]+\/)?(\d+)/);
  if (itmMatch && itmMatch[1]) {
    return itmMatch[1];
  }
  
  // Pattern: ?item=<itemId>
  const itemParam = urlObj.searchParams.get('item');
  if (itemParam && /^\d+$/.test(itemParam)) {
    return itemParam;
  }
  
  return null;
}

/**
 * Extract Amazon ASIN from URL.
 * 
 * Patterns:
 * - /dp/<ASIN>
 * - /gp/product/<ASIN>
 * - ?asin=<ASIN>
 * 
 * @param {URL} urlObj - Parsed URL object
 * @returns {string|null} ASIN or null
 */
function extractAmazonAsin(urlObj) {
  const pathname = urlObj.pathname;
  
  // Pattern: /dp/<ASIN>
  const dpMatch = pathname.match(/\/dp\/([A-Z0-9]{10})/);
  if (dpMatch && dpMatch[1]) {
    return dpMatch[1];
  }
  
  // Pattern: /gp/product/<ASIN>
  const gpMatch = pathname.match(/\/gp\/product\/([A-Z0-9]{10})/);
  if (gpMatch && gpMatch[1]) {
    return gpMatch[1];
  }
  
  // Pattern: ?asin=<ASIN>
  const asinParam = urlObj.searchParams.get('asin');
  if (asinParam && /^[A-Z0-9]{10}$/.test(asinParam)) {
    return asinParam;
  }
  
  return null;
}

/**
 * Clean tracking parameters from URL.
 * 
 * @param {URL} urlObj - Parsed URL object
 * @returns {string} Clean URL
 */
function cleanTrackingParams(urlObj) {
  // Tracking/marketing parameters to remove
  const trackingParams = new Set([
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
    'mkcid', 'mkevt', 'mkrid', 'campid', 'toolid', 'customid',
    'gclid', 'fbclid', 'msclkid',
    '_encoding', 'pd_rd_i', 'pd_rd_r', 'pd_rd_w', 'pd_rd_wg',
    'ref', 'ref_', 'referrer',
  ]);
  
  // Keep only non-tracking parameters
  const cleanParams = new URLSearchParams();
  
  for (const [key, value] of urlObj.searchParams.entries()) {
    if (!trackingParams.has(key.toLowerCase())) {
      cleanParams.append(key, value);
    }
  }
  
  // Build clean URL
  let cleanUrl = `${urlObj.protocol}//${urlObj.host}${urlObj.pathname}`;
  
  const paramsString = cleanParams.toString();
  if (paramsString) {
    cleanUrl += `?${paramsString}`;
  }
  
  return cleanUrl;
}

/**
 * Shorten URL for display while keeping it clickable.
 * Uses the cleanUrl approach (removes tracking params).
 * 
 * @param {string} url - Full URL to shorten
 * @returns {string} Shortened URL
 */
export function shortenUrl(url) {
  return formatUrlForWhatsapp(url);
}

export default {
  formatUrlForWhatsapp,
  shortenUrl,
};

