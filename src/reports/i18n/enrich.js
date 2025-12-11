/**
 * Data enrichment for vehicle-part pairs
 *
 * Adds normalized/translated fields using:
 * 1. Dictionary lookups (always)
 * 2. Cache lookups (if enabled)
 * 3. Provider translation (if translateMissing enabled)
 * 4. Fallback normalization
 */

import {
  translateMake,
  translatePart,
  normalizeModel,
  setTranslateMissing,
  resetMetrics,
  printMetricsSummary,
} from './translator.js';
import { normalizeSpaces, polishTestingValue } from './normalize.js';

/**
 * Build the "Testing" column value by concatenating normalized fields.
 * Format: "<Make> <Model> <Year> <PartDescription>"
 *
 * @param {Object} pair - Vehicle-part pair object
 * @param {string} [pair.vehicleMake] - Raw make
 * @param {string} [pair.vehicleModel] - Raw model
 * @param {number|string} [pair.year] - Year
 * @param {string} [pair.partDescription] - Raw part description
 * @returns {Promise<string>} Concatenated normalized string
 */
export async function buildTestingField(pair) {
  const parts = [];

  // Translate/normalize make
  if (pair.vehicleMake) {
    const make = await translateMake(pair.vehicleMake);
    if (make) parts.push(make);
  }

  // Normalize model (Hebrew kept as-is, Latin title-cased with acronym preservation)
  if (pair.vehicleModel) {
    const model = await normalizeModel(pair.vehicleModel);
    if (model) parts.push(model);
  }

  // Year as-is (convert to string)
  if (pair.year) {
    parts.push(String(pair.year));
  }

  // Translate/normalize part description
  if (pair.partDescription) {
    const part = await translatePart(pair.partDescription);
    if (part) parts.push(part);
  }

  // Join, normalize spaces, polish (preserve acronyms)
  const raw = parts.join(' ');
  return polishTestingValue(raw);
}

/**
 * Enrich an array of vehicle-part pairs with the "testing" field.
 *
 * @param {Array<Object>} pairs - Array of vehicle-part pair objects
 * @param {Object} [options] - Options
 * @param {boolean} [options.translateMissing=false] - Use provider for missing terms
 * @returns {Promise<Array<Object>>} Pairs with added "testing" field
 */
export async function enrichPairsWithTesting(pairs, options = {}) {
  const { translateMissing = false } = options;

  // Configure translator and reset metrics
  resetMetrics();
  setTranslateMissing(translateMissing);

  const enriched = [];

  for (const pair of pairs) {
    const testing = await buildTestingField(pair);
    enriched.push({
      ...pair,
      testing,
    });
  }

  // Print metrics summary
  printMetricsSummary();

  return enriched;
}
