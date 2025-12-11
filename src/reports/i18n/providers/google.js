/**
 * Google Translate API provider (stub)
 *
 * This is a placeholder for future Google Translate integration.
 * Currently throws NotConfigured error - no network calls are made.
 */

/**
 * Translate Hebrew text to English using Google Translate API.
 * @param {string} _text - Text to translate (unused in stub)
 * @returns {Promise<string>}
 * @throws {Error} Always throws NotConfigured error in stub
 */
export async function translateHeToEn(_text) {
  throw Object.assign(new Error('NotConfigured'), { code: 'NOT_CONFIGURED' });
}

