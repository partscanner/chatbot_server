/**
 * Google Translate API Provider
 *
 * Phase 4: Hardened with fail-fast + resilient behavior.
 *
 * Features:
 * - Per-environment key resolution (GOOGLE_API_KEY_DEV/PROD via config)
 * - Dev: warn + allow fallback to dictionary if key missing
 * - Prod: fail-fast if key missing
 * - Respects I18N_PROVIDER_MAX_CALLS cap
 * - Structured logs: providerHits, capped, latencyMs
 * - Exponential backoff with jitter (max 3 retries) for 429/5xx
 * - Token bucket rate limiting (5 req/s)
 */

const LOG_PREFIX = '[GOOGLE-TRANSLATE]';

// ─────────────────────────────────────────────────────────────────────────────
// Configuration
// ─────────────────────────────────────────────────────────────────────────────

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 1000;
const MAX_DELAY_MS = 10000;

// Token bucket rate limiter (5 requests per second)
const BUCKET_CAPACITY = 5;
const REFILL_RATE_MS = 200; // 1 token every 200ms = 5/sec

let tokenBucket = BUCKET_CAPACITY;
let lastRefillTime = Date.now();

// ─────────────────────────────────────────────────────────────────────────────
// Phase 4: Provider Call Tracking
// ─────────────────────────────────────────────────────────────────────────────

let providerHits = 0;
let providerCapped = false;

/**
 * Get the max calls limit from config/env
 * @returns {number}
 */
function getMaxCalls() {
  // Try to load from config, fallback to env, default to 200
  try {
    // Dynamic import would be async, so use process.env directly
    return parseInt(process.env.I18N_PROVIDER_MAX_CALLS || '200', 10);
  } catch {
    return 200;
  }
}

/**
 * Reset provider call tracking (for testing)
 */
export function resetProviderStats() {
  providerHits = 0;
  providerCapped = false;
}

/**
 * Get current provider statistics
 * @returns {{ hits: number, maxCalls: number, capped: boolean }}
 */
export function getProviderStats() {
  return {
    hits: providerHits,
    maxCalls: getMaxCalls(),
    capped: providerCapped,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Rate Limiting
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Refill token bucket based on elapsed time.
 */
function refillBucket() {
  const now = Date.now();
  const elapsed = now - lastRefillTime;
  const tokensToAdd = Math.floor(elapsed / REFILL_RATE_MS);

  if (tokensToAdd > 0) {
    tokenBucket = Math.min(BUCKET_CAPACITY, tokenBucket + tokensToAdd);
    lastRefillTime = now;
  }
}

/**
 * Wait for a token to become available.
 * @returns {Promise<void>}
 */
async function acquireToken() {
  refillBucket();

  while (tokenBucket < 1) {
    await sleep(REFILL_RATE_MS);
    refillBucket();
  }

  tokenBucket--;
}

/**
 * Sleep for a specified duration.
 * @param {number} ms - Milliseconds to sleep
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Calculate exponential backoff delay with jitter.
 * @param {number} attempt - Current attempt number (0-indexed)
 * @returns {number} Delay in milliseconds
 */
function calculateBackoff(attempt) {
  const exponentialDelay = BASE_DELAY_MS * Math.pow(2, attempt);
  const jitter = Math.random() * 0.3 * exponentialDelay; // 0-30% jitter
  return Math.min(exponentialDelay + jitter, MAX_DELAY_MS);
}

// ─────────────────────────────────────────────────────────────────────────────
// Phase 4: Environment-Aware Key Resolution
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Get the current APP_ENV
 * @returns {'development' | 'production' | undefined}
 */
function getAppEnv() {
  return process.env.APP_ENV;
}

/**
 * Check if the provider is configured.
 * @returns {boolean}
 */
export function isGoogleConfigured() {
  if (process.env.TRANSLATE_PROVIDER !== 'google') {
    return false;
  }

  // Check for per-environment key first, then fallback
  const appEnv = getAppEnv();
  if (appEnv === 'development') {
    return !!(process.env.GOOGLE_API_KEY_DEV || process.env.GOOGLE_API_KEY);
  } else if (appEnv === 'production') {
    return !!(process.env.GOOGLE_API_KEY_PROD || process.env.GOOGLE_API_KEY);
  }

  // Fallback for unknown APP_ENV
  return !!process.env.GOOGLE_API_KEY;
}

/**
 * Get API key from environment (per-env resolution).
 * @returns {string | null}
 */
function getApiKey() {
  const appEnv = getAppEnv();

  if (appEnv === 'development') {
    return process.env.GOOGLE_API_KEY_DEV || process.env.GOOGLE_API_KEY || null;
  } else if (appEnv === 'production') {
    return process.env.GOOGLE_API_KEY_PROD || process.env.GOOGLE_API_KEY || null;
  }

  // Fallback
  return process.env.GOOGLE_API_KEY || null;
}

/**
 * Check if provider is enabled.
 * @returns {boolean}
 */
function isProviderEnabled() {
  return process.env.TRANSLATE_PROVIDER === 'google';
}

/**
 * Validate configuration with fail-fast for production.
 * @throws {Error} In production if key is missing
 * @returns {{ configured: boolean, warning?: string }}
 */
export function validateGoogleConfig() {
  if (!isProviderEnabled()) {
    return { configured: false };
  }

  const key = getApiKey();
  const appEnv = getAppEnv();

  if (!key) {
    if (appEnv === 'production') {
      // Fail-fast in production
      const varName = 'GOOGLE_API_KEY_PROD';
      throw Object.assign(
        new Error(
          `FATAL: ${varName} is required when TRANSLATE_PROVIDER=google in production. ` +
            `Set ${varName} or disable translation with TRANSLATE_PROVIDER=none.`
        ),
        { code: 'MISSING_GOOGLE_KEY_PROD' }
      );
    } else {
      // Warn in development
      console.warn(
        `${LOG_PREFIX} ⚠️  GOOGLE_API_KEY_DEV not set. ` +
          `Translation will fall back to dictionary only.`
      );
      return { configured: false, warning: 'Missing key, dictionary fallback active' };
    }
  }

  return { configured: true };
}

// ─────────────────────────────────────────────────────────────────────────────
// Translation
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Translate text using Google Cloud Translate API v2.
 *
 * Phase 4 enhancements:
 * - Respects I18N_PROVIDER_MAX_CALLS cap
 * - Structured logging with latency
 * - Per-environment key resolution
 *
 * @param {string} text - Text to translate
 * @param {string} [target='en'] - Target language code
 * @param {string} [source='he'] - Source language code
 * @returns {Promise<string>} Translated text
 * @throws {Error} If not configured or translation fails after retries
 */
export async function translateText(text, target = 'en', source = 'he') {
  const startTime = Date.now();

  // Check configuration
  if (!isProviderEnabled()) {
    throw Object.assign(new Error('TRANSLATE_PROVIDER is not google'), {
      code: 'NOT_CONFIGURED',
    });
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    const appEnv = getAppEnv();
    if (appEnv === 'production') {
      throw Object.assign(
        new Error('GOOGLE_API_KEY_PROD not configured for production'),
        { code: 'NOT_CONFIGURED' }
      );
    }
    throw Object.assign(
      new Error('GOOGLE_API_KEY not configured'),
      { code: 'NOT_CONFIGURED' }
    );
  }

  // Check max calls cap
  const maxCalls = getMaxCalls();
  if (providerHits >= maxCalls) {
    if (!providerCapped) {
      providerCapped = true;
      console.warn(`${LOG_PREFIX} Max calls reached (${maxCalls}). Subsequent calls will throw.`);
    }
    logStructured({
      action: 'cap_exceeded',
      text: text.slice(0, 20),
      hits: providerHits,
      maxCalls,
      capped: true,
    });
    throw Object.assign(
      new Error(`Provider max calls exceeded (${maxCalls})`),
      { code: 'MAX_CALLS_EXCEEDED' }
    );
  }

  // Acquire rate limit token
  await acquireToken();

  const url = `https://translation.googleapis.com/language/translate/v2?key=${apiKey}`;

  const body = JSON.stringify({
    q: text,
    source,
    target,
    format: 'text',
  });

  let lastError = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body,
      });

      // Handle rate limiting (429) and server errors (5xx)
      if (response.status === 429 || response.status >= 500) {
        const delay = calculateBackoff(attempt);
        logStructured({
          action: 'retry',
          attempt: attempt + 1,
          maxRetries: MAX_RETRIES + 1,
          status: response.status,
          delayMs: Math.round(delay),
        });

        if (attempt < MAX_RETRIES) {
          await sleep(delay);
          continue;
        }
      }

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Google Translate API error: ${response.status} - ${errorText}`);
      }

      const data = await response.json();

      if (data.data?.translations?.[0]?.translatedText) {
        const translated = data.data.translations[0].translatedText;
        const latencyMs = Date.now() - startTime;
        providerHits++;

        logStructured({
          action: 'translate',
          source: text.slice(0, 30),
          result: translated.slice(0, 30),
          latencyMs,
          hits: providerHits,
          maxCalls,
          capped: providerHits >= maxCalls,
        });

        return translated.trim();
      }

      throw new Error('Unexpected response format from Google Translate');
    } catch (err) {
      lastError = err;

      // Don't retry for configuration errors
      if (err.code === 'NOT_CONFIGURED' || err.code === 'MAX_CALLS_EXCEEDED') {
        throw err;
      }

      // Network errors - retry with backoff
      if (attempt < MAX_RETRIES) {
        const delay = calculateBackoff(attempt);
        logStructured({
          action: 'retry',
          attempt: attempt + 1,
          maxRetries: MAX_RETRIES + 1,
          error: err.message,
          delayMs: Math.round(delay),
        });
        await sleep(delay);
      }
    }
  }

  // All retries exhausted
  const latencyMs = Date.now() - startTime;
  logStructured({
    action: 'failed',
    error: lastError?.message,
    latencyMs,
    hits: providerHits,
  });

  throw lastError || new Error('Translation failed after retries');
}

/**
 * Translate Hebrew text to English (convenience wrapper).
 * @param {string} text - Hebrew text
 * @returns {Promise<string>} English translation
 */
export async function translateHeToEn(text) {
  return translateText(text, 'en', 'he');
}

// ─────────────────────────────────────────────────────────────────────────────
// Phase 4: Structured Logging
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Log structured data for observability
 * @param {object} data
 */
function logStructured(data) {
  const logLevel = process.env.LOG_LEVEL || 'info';
  const isDebug = logLevel === 'debug';

  // Always log errors and retries; debug for successful translations
  if (data.action === 'translate' && !isDebug) {
    return;
  }

  console.log(`${LOG_PREFIX}`, JSON.stringify(data));
}
