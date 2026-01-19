/**
 * n8n Integration Module
 * 
 * Public API for n8n parts search automation.
 * Re-exports client functions and type definitions.
 */

import { searchParts } from './client.js';
import { N8N_ERROR_CODES } from './types.js';

export { searchParts, N8N_ERROR_CODES };

export default {
  searchParts,
  N8N_ERROR_CODES,
};

