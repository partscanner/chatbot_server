/**
 * Normalizes an Israeli license plate to digits-only format.
 * Single source of truth for plate normalization.
 * 
 * @param {string} text - Raw license plate text
 * @returns {string|null} - Normalized plate (7-8 digits) or null if invalid
 */
export function normalizePlate(text) {
  if (!text || typeof text !== 'string') {
    return null;
  }

  const digitsOnly = text.replace(/\D/g, '');

  if (digitsOnly.length < 7 || digitsOnly.length > 8) {
    return null;
  }

  return digitsOnly;
}

/**
 * Validates an Israeli license plate format.
 * Uses normalizePlate as single source of truth.
 * 
 * @param {string} text - Raw license plate text
 * @returns {{valid: boolean, normalized: string|null}}
 */
export function isValidIsraeliPlate(text) {
  const normalized = normalizePlate(text);

  if (normalized) {
    return {
      valid: true,
      normalized
    };
  }

  return {
    valid: false,
    normalized: null
  };
}

export default {
  normalizePlate,
  isValidIsraeliPlate
};

