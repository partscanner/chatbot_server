/**
 * Google Translate API provider
 *
 * Translates text using Google Cloud Translate API v2.
 * Features:
 * - Exponential backoff with jitter (max 3 retries)
 * - Token bucket rate limiting (5 req/s)
 * - Graceful error handling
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

/**
 * Check if the provider is configured.
 * @returns {boolean}
 */
export function isGoogleConfigured() {
  return !!(
    process.env.TRANSLATE_PROVIDER === 'google' &&
    process.env.GOOGLE_API_KEY
  );
}

/**
 * Get API key from environment.
 * @returns {string}
 * @throws {Error} If not configured
 */
function getApiKey() {
  const key = process.env.GOOGLE_API_KEY;
  if (!key) {
    throw Object.assign(new Error('GOOGLE_API_KEY not configured'), {
      code: 'NOT_CONFIGURED',
    });
  }
  return key;
}

/**
 * Check if provider is enabled.
 * @returns {boolean}
 */
function isProviderEnabled() {
  return process.env.TRANSLATE_PROVIDER === 'google';
}

/**
 * Translate text using Google Cloud Translate API v2.
 *
 * @param {string} text - Text to translate
 * @param {string} [target='en'] - Target language code
 * @param {string} [source='he'] - Source language code
 * @returns {Promise<string>} Translated text
 * @throws {Error} If not configured or translation fails after retries
 */
export async function translateText(text, target = 'en', source = 'he') {
  // Check configuration
  if (!isProviderEnabled()) {
    throw Object.assign(new Error('TRANSLATE_PROVIDER is not google'), {
      code: 'NOT_CONFIGURED',
    });
  }

  const apiKey = getApiKey();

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
        console.warn(
          `${LOG_PREFIX} Retry ${attempt + 1}/${MAX_RETRIES + 1}: ` +
            `status=${response.status}, waiting ${Math.round(delay)}ms`
        );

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
        console.log(`${LOG_PREFIX} "${text}" → "${translated}"`);
        return translated.trim();
      }

      throw new Error('Unexpected response format from Google Translate');
    } catch (err) {
      lastError = err;

      // Don't retry for configuration errors
      if (err.code === 'NOT_CONFIGURED') {
        throw err;
      }

      // Network errors - retry with backoff
      if (attempt < MAX_RETRIES) {
        const delay = calculateBackoff(attempt);
        console.warn(
          `${LOG_PREFIX} Retry ${attempt + 1}/${MAX_RETRIES + 1}: ` +
            `error=${err.message}, waiting ${Math.round(delay)}ms`
        );
        await sleep(delay);
      }
    }
  }

  // All retries exhausted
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
