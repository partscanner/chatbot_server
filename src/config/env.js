/**
 * Environment Configuration (Backward Compatibility Layer)
 *
 * Re-exports configuration from runtimeEnv.js for backward compatibility.
 * All new code should import directly from './runtimeEnv.js'.
 *
 * This file maintains the existing API so that existing imports continue to work:
 *   import config from './config/env.js';
 *   // config.whatsapp.phoneNumberId, config.mongodb.uri, etc.
 *
 * Migration path:
 *   Old: import config from './config/env.js';
 *   New: import config from './config/runtimeEnv.js';
 *
 * Both work identically.
 */

// Re-export everything from runtimeEnv
export {
  default,
  redact,
  getDbNameFromUri,
  logBootBanner,
  getEnvSummary,
  getRedactedSummary,
} from './runtimeEnv.js';

// For named imports of the env object (legacy pattern)
import config from './runtimeEnv.js';
export const env = config;
