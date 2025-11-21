/**
 * Normalizes vehicle manufacturer and model from Israeli GOV API response.
 * Handles Hebrew-to-English translation and redundant prefix removal.
 * 
 * Based on working GOV API implementation.
 */

// Hebrew to English manufacturer name mapping
const HEBREW_TO_ENGLISH_MAKE = {
  'טויוטה': 'TOYOTA',
  'מאזדה': 'MAZDA',
  'סוזוקי': 'SUZUKI',
  'מיצובישי': 'MITSUBISHI',
  'סובארו': 'SUBARU',
  'יונדאי': 'HYUNDAI',
  'קיה': 'KIA',
  'ניסאן': 'NISSAN',
  'הונדה': 'HONDA',
  'פולקסווגן': 'VOLKSWAGEN',
  'מרצדס בנץ': 'MERCEDES BENZ',
  'ב מ וו': 'BMW',
  'פיג\'ו': 'PEUGEOT',
  'רנו': 'RENAULT',
  'סיטרואן': 'CITROEN',
  'סקודה': 'SKODA',
  'סיאט': 'SEAT',
  'אאודי': 'AUDI',
  'פורד': 'FORD',
  'שברולט': 'CHEVROLET',
  'פיאט': 'FIAT',
  'אופל': 'OPEL',
  'וולוו': 'VOLVO'
};

/**
 * Translates Hebrew manufacturer name to English
 * @param {string} hebrewName - Manufacturer name in Hebrew
 * @returns {string} English manufacturer name or original if not found
 */
function translateHebrewMake(hebrewName) {
  if (!hebrewName || typeof hebrewName !== 'string') {
    return hebrewName;
  }

  const normalized = hebrewName.trim();
  return HEBREW_TO_ENGLISH_MAKE[normalized] || hebrewName;
}

/**
 * Extracts and normalizes manufacturer and model from GOV API fields.
 * 
 * @param {Object} params
 * @param {string} params.tozeret_nm - Manufacturer name field (Hebrew or English)
 * @param {string} params.kinuy_mishari - Full vehicle name (e.g., "TOYOTA COROLLA")
 * @returns {{make: string|null, model: string|null}}
 * 
 * @example
 * normalizeMakeModel({ tozeret_nm: "TOYOTA", kinuy_mishari: "TOYOTA COROLLA" })
 * // Returns: { make: "TOYOTA", model: "COROLLA" }
 * 
 * @example
 * normalizeMakeModel({ tozeret_nm: "טויוטה", kinuy_mishari: "COROLLA" })
 * // Returns: { make: "TOYOTA", model: "COROLLA" }
 */
export function normalizeMakeModel({ tozeret_nm, kinuy_mishari }) {
  let make = null;
  let model = null;

  // Extract and normalize manufacturer
  if (tozeret_nm) {
    make = translateHebrewMake(tozeret_nm.trim().toUpperCase());
  }

  // Extract model
  if (kinuy_mishari) {
    let modelText = kinuy_mishari.trim();

    // If kinuy_mishari starts with manufacturer name, remove the redundant prefix
    if (make && modelText.toUpperCase().startsWith(make.toUpperCase())) {
      modelText = modelText.substring(make.length).trim();
    }

    // Clean up extra whitespace
    model = modelText.replace(/\s+/g, ' ').trim() || null;
  }

  return { make, model };
}

export default {
  normalizeMakeModel,
  translateHebrewMake
};

