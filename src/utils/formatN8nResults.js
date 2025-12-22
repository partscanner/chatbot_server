/**
 * n8n Results Formatter for WhatsApp
 * 
 * Converts n8n search results (0-3 items) into WhatsApp-ready text blocks.
 */

import { formatUrlForWhatsapp } from './formatUrlForWhatsapp.js';

/**
 * Format n8n search results for WhatsApp message.
 * 
 * Returns empty string if no results.
 * Returns formatted block with header + items if results exist.
 * 
 * @param {Array} results - n8n search results (0-3 items)
 * @param {string} language - User language ('he' or 'en')
 * @returns {string} Formatted WhatsApp message (or empty string)
 */
export function formatN8nResults(results, language = 'he') {
  if (!results || !Array.isArray(results) || results.length === 0) {
    return '';
  }
  
  // Limit to 3 results max
  const items = results.slice(0, 3);
  
  // Build header
  const header = language === 'he' 
    ? 'מצאתי כמה אפשרויות עבורך:'
    : 'I found a few options for you:';
  
  // Build items
  const formattedItems = items.map((item, index) => {
    return formatResultItem(item, language);
  }).filter(Boolean); // Remove any null/empty items
  
  if (formattedItems.length === 0) {
    return ''; // All items failed formatting
  }
  
  // Combine: header + blank line + items (separated by blank lines)
  return `${header}\n\n${formattedItems.join('\n\n')}`;
}

/**
 * Format a single result item.
 * 
 * Format:
 * 🔹 Title - Price
 * URL
 * 
 * @param {Object} item - Result item from n8n
 * @param {string} language - User language
 * @returns {string|null} Formatted item or null if invalid
 */
function formatResultItem(item, language) {
  if (!item || typeof item !== 'object') {
    return null;
  }
  
  const { title, url, price, source } = item;
  
  // Required fields
  if (!title || !url) {
    return null;
  }
  
  // Build first line: bullet + title + price (if exists)
  let firstLine = `🔹 ${title.trim()}`;
  
  if (price && typeof price === 'string' && price.trim()) {
    firstLine += ` - ${price.trim()}`;
  }
  
  // Format URL for readability
  const formattedUrl = formatUrlForWhatsapp(url);
  
  // Return: title line + URL line
  return `${firstLine}\n${formattedUrl}`;
}

/**
 * Check if n8n results should be displayed (non-empty array).
 * 
 * @param {Array} results - n8n results array
 * @returns {boolean} True if results should be displayed
 */
export function hasResults(results) {
  return Array.isArray(results) && results.length > 0;
}

export default {
  formatN8nResults,
  hasResults,
};

