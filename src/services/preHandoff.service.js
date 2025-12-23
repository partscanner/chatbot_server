/**
 * Pre-Handoff Service
 * 
 * Orchestrates the pre-handoff automation (n8n parts search) before creating
 * the human handoff conversation.
 * 
 * Key responsibilities:
 * - Normalize user/vehicle data into clean English using Report translation pipeline
 * - Call n8n client (never throws)
 * - Return structured outcome with status classification
 * - Handle NO_RESULTS scenarios with customer notification
 * 
 * Status values:
 * - success_with_results: n8n returned 1-3 results with URLs
 * - no_results: n8n succeeded but returned 0 results or no URLs
 * - failed: n8n call failed (timeout/network/invalid response/etc)
 * - disabled: n8n integration is disabled in config
 */

import { searchParts } from '../integrations/n8n/index.js';
import config from '../config/runtimeEnv.js';
import { shortId } from '../utils/requestId.js';
import { translateMake, translatePart, normalizeModel } from '../reports/i18n/translator.js';
import { normalizeSpaces } from '../reports/i18n/normalize.js';
import { getMessage } from '../i18n/index.js';

/**
 * Execute pre-handoff automation.
 * 
 * Always returns a normalized outcome object (never throws).
 * 
 * @param {Object} user - User model instance
 * @param {string} partDescription - Part description from user
 * @param {string} [requestId] - Optional request correlation ID
 * @returns {Promise<Object>} Structured outcome
 */
export async function executePreHandoff(user, partDescription, requestId = null) {
  const rid = shortId(requestId);
  const startTime = Date.now();
  
  console.log(`[PreHandoff][rid:${rid}] Executing pre-handoff automation for user: ${user.phone}`);
  
  // Check for DEV-only forced NO_RESULTS scenario
  if (config.isDev && process.env.N8N_FORCE_NO_RESULTS_DEV === 'true') {
    console.log(`[PreHandoff][rid:${rid}] ⚠️  N8N_FORCE_NO_RESULTS_DEV=true - simulating NO_RESULTS`);
    const normalized = await buildNormalizedPayload(user, partDescription);
    const lang = user.language || 'he';
    const customerMessageText = getMessage(lang, 'noResultsHumanFollowup', {});
    
    return {
      status: 'no_results',
      results: [],
      urls: [],
      resultsCount: 0,
      errorCode: null,
      errorMessage: null,
      normalized,
      customerNotified: true,
      customerMessageKey: 'noResultsHumanFollowup',
      customerMessageText,
      meta: {
        requestId: requestId || undefined,
        durationMs: 0,
        attempts: 0,
        timestamp: new Date().toISOString(),
        forced: true,
      },
    };
  }
  
  // Build normalized payload using Report translation pipeline
  const normalized = await buildNormalizedPayload(user, partDescription);
  
  console.log(`[PreHandoff][rid:${rid}] 📝 Normalized payload (Report pipeline):`);
  console.log(`[PreHandoff][rid:${rid}]    searchline: "${normalized.searchline}"`);
  console.log(`[PreHandoff][rid:${rid}]    car_type: "${normalized.car_type}"`);
  
  // Check if n8n is enabled
  if (!config.n8n) {
    console.log(`[PreHandoff][rid:${rid}] n8n integration is disabled, skipping`);
    return {
      status: 'disabled',
      results: [],
      urls: [],
      resultsCount: 0,
      errorCode: 'DISABLED',
      errorMessage: null,
      normalized,
      customerNotified: false,
      customerMessageKey: null,
      customerMessageText: null,
      meta: {
        requestId: requestId || undefined,
        durationMs: Date.now() - startTime,
        timestamp: new Date().toISOString(),
      },
    };
  }
  
  // Build legacy n8n request payload (only searchline + car_type)
  const payload = {
    searchline: normalized.searchline,
    car_type: normalized.car_type
  };
  
  console.log(`[PreHandoff][rid:${rid}] 🚀 Calling n8n webhook:`);
  console.log(`[PreHandoff][rid:${rid}]    URL: ${config.n8n.webhookUrl}`);
  console.log(`[PreHandoff][rid:${rid}]    Payload: ${JSON.stringify(payload)}`);
  console.log(`[PreHandoff][rid:${rid}]    Timeout: ${config.n8n.timeoutMs}ms`);
  console.log(`[PreHandoff][rid:${rid}]    Auth: ${config.n8n.authToken ? '***configured***' : 'none'}`);
  
  // Call n8n (never throws, always returns normalized response)
  const n8nResponse = await searchParts(payload, requestId);
  
  const totalDuration = Date.now() - startTime;
  
  console.log(`[PreHandoff][rid:${rid}] ✅ n8n response received:`);
  console.log(`[PreHandoff][rid:${rid}]    Success: ${n8nResponse.success}`);
  console.log(`[PreHandoff][rid:${rid}]    URLs count: ${n8nResponse.urls?.length || 0}`);
  console.log(`[PreHandoff][rid:${rid}]    Count: ${n8nResponse.count || 0}`);
  console.log(`[PreHandoff][rid:${rid}]    Duration: ${totalDuration}ms`);
  console.log(`[PreHandoff][rid:${rid}]    Error code: ${n8nResponse.errorCode || 'none'}`);
  
  // Classify outcome with enhanced data (pass user language for i18n)
  const outcome = classifyOutcome(n8nResponse, requestId, totalDuration, normalized, user.language || 'he');
  
  console.log(`[PreHandoff][rid:${rid}] 📊 Pre-handoff outcome: ${outcome.status}`);
  if (outcome.customerNotified) {
    console.log(`[PreHandoff][rid:${rid}] 💬 Customer message (${user.language || 'he'}): ${outcome.customerMessageKey}`);
  }
  
  return outcome;
}

/**
 * Build normalized payload using Report translation pipeline with aggressive Hebrew removal.
 * 
 * Returns clean English text for searchline and car_type, suitable for n8n/SerpApi.
 * 
 * CRITICAL: car_type MUST NOT contain Hebrew characters. If translation fails, use fallback logic.
 * 
 * Pipeline:
 * - Part: translatePart() - dict → cache → provider → fallback
 * - Make: vehicle.makeEn (if exists) → translateMake() → translateHebrewMake() → strip Hebrew
 * - Model: vehicle.modelEn (if exists) → normalizeModel() → strip Hebrew
 * 
 * @param {Object} user - User model instance
 * @param {string} partDescription - Part description from user
 * @returns {Promise<Object>} { searchline, car_type }
 */
async function buildNormalizedPayload(user, partDescription) {
  // Translate part description to English using Report pipeline
  const searchline = await translatePart(normalizeSpaces(partDescription));
  
  // Extract vehicle info with preference for English fields
  const rawMake = user.lastVehicle?.make || 'UNKNOWN';
  const rawModel = user.lastVehicle?.model || '';
  const year = user.lastVehicle?.year;
  const makeEn = user.lastVehicle?.makeEn; // If GOV API provided English make
  const modelEn = user.lastVehicle?.modelEn; // If GOV API provided English model
  
  console.log(`[PreHandoff] 📝 Vehicle data: make="${rawMake}", model="${rawModel}", year=${year}`);
  console.log(`[PreHandoff] 📝 Vehicle EN fields: makeEn="${makeEn || 'N/A'}", modelEn="${modelEn || 'N/A'}"`);
  
  // Translate make to English with aggressive fallback
  let make = makeEn || await translateMake(normalizeSpaces(rawMake));
  
  // If make still contains Hebrew after translation, strip location suffixes and retry
  if (hasHebrew(make)) {
    console.log(`[PreHandoff] ⚠️  Make contains Hebrew after translateMake: "${make}"`);
    
    // Strip location suffixes like "סלובקיה" (Slovakia) and retry translation
    const makeClean = rawMake.split(/\s+/)[0] || rawMake; // Take first word only
    console.log(`[PreHandoff] 🔄 Retrying translateMake with first word only: "${makeClean}"`);
    make = await translateMake(normalizeSpaces(makeClean));
  }
  
  // Final fallback: if STILL Hebrew, strip non-ASCII
  if (hasHebrew(make)) {
    console.log(`[PreHandoff] ⚠️  Make STILL contains Hebrew after retry, stripping non-ASCII: "${make}"`);
    make = make.replace(/[^\x00-\x7F\s]/g, '').trim() || 'UNKNOWN';
    console.log(`[PreHandoff] 🔄 After stripping: "${make}"`);
  }
  
  // Translate model to English with fallback
  let model = modelEn || (rawModel ? await normalizeModel(normalizeSpaces(rawModel)) : '');
  
  // If model contains Hebrew, strip it (better to have empty than Hebrew)
  if (hasHebrew(model)) {
    console.log(`[PreHandoff] ⚠️  Model contains Hebrew, stripping: "${model}"`);
    // Keep only Latin/ASCII characters and spaces
    model = model.replace(/[^\x00-\x7F\s]/g, '').trim();
    if (!model) {
      model = ''; // Empty if nothing left after Hebrew removal
    }
  }
  
  // Build car_type as "Make Model Year" (clean English only)
  const parts = [make];
  if (model) parts.push(model);
  if (year) parts.push(String(year));
  
  const car_type = parts.join(' ');
  
  console.log(`[PreHandoff] ✅ Normalized car_type: "${car_type}"`);
  
  // Final safety check: NO Hebrew in car_type
  if (hasHebrew(car_type)) {
    console.error(`[PreHandoff] ❌ CRITICAL: car_type still contains Hebrew! Using fallback: "${car_type}"`);
    // Last resort: strip all non-ASCII
    const fallback = car_type.replace(/[^\x00-\x7F\s]/g, '').trim() || 'UNKNOWN';
    return {
      searchline: searchline || partDescription.trim(),
      car_type: fallback
    };
  }
  
  return {
    searchline: searchline || partDescription.trim(),
    car_type: car_type || 'UNKNOWN'
  };
}

/**
 * Check if text contains Hebrew characters.
 * @param {string} text - Text to check
 * @returns {boolean} True if contains Hebrew
 */
function hasHebrew(text) {
  return /[\u0590-\u05FF]/.test(text);
}

/**
 * Classify n8n response into structured outcome.
 * 
 * Enhanced with NO_RESULTS detection and customer notification data.
 * 
 * Rules:
 * - success_with_results: success + resultsCount > 0 + urlsCount > 0
 * - no_results: success but resultsCount === 0 OR urlsCount === 0
 * - failed: !success (timeout, network, invalid response, etc.)
 * - disabled: n8n is disabled (handled separately)
 * 
 * @param {Object} n8nResponse - Response from n8n client
 * @param {string} [requestId] - Request ID
 * @param {number} totalDurationMs - Total duration from start
 * @param {Object} normalized - Normalized payload (searchline, car_type)
 * @param {string} lang - User language for i18n message
 * @returns {Object} Classified outcome
 */
function classifyOutcome(n8nResponse, requestId, totalDurationMs, normalized, lang = 'he') {
  const timestamp = new Date().toISOString();
  
  // NEW CONTRACT: Use urls and count directly (source of truth)
  const urls = n8nResponse.urls || [];
  const count = n8nResponse.count || 0;
  const urlsCount = urls.length;
  
  // Keep results for backward compatibility with formatN8nResults
  const results = n8nResponse.results || [];
  
  // Get i18n NO_RESULTS message for user's language
  const noResultsMessage = getMessage(lang, 'noResultsHumanFollowup', {});
  
  // Base meta object
  const meta = {
    requestId: requestId || undefined,
    durationMs: totalDurationMs,
    attempts: n8nResponse.meta?.attempts || 0,
    timestamp,
  };
  
  // Failed case (timeout, network, invalid response, etc.)
  if (!n8nResponse.success) {
    return {
      status: 'failed',
      results: [],
      urls: [],
      resultsCount: 0,
      errorCode: n8nResponse.errorCode || 'UNKNOWN',
      errorMessage: n8nResponse.errorMessage || null,
      normalized,
      customerNotified: true,
      customerMessageKey: 'noResultsHumanFollowup',
      customerMessageText: noResultsMessage,
      meta,
    };
  }
  
  // Determine if we have results: urlsCount > 0 OR count > 0
  const hasResults = urlsCount > 0 || count > 0;
  
  // NO_RESULTS case (success but no URLs and count=0)
  if (!hasResults) {
    return {
      status: 'no_results',
      results,
      urls,
      resultsCount: count,
      errorCode: null,
      errorMessage: null,
      normalized,
      customerNotified: true,
      customerMessageKey: 'noResultsHumanFollowup',
      customerMessageText: noResultsMessage,
      meta,
    };
  }
  
  // Success with results (URLs exist or count > 0)
  return {
    status: 'success_with_results',
    results: results.slice(0, 3), // Max 3 results for formatting
    urls: urls.slice(0, 3), // Max 3 URLs
    resultsCount: Math.min(count, 3),
    errorCode: null,
    errorMessage: null,
    normalized,
    customerNotified: false,
    customerMessageKey: null,
    customerMessageText: null,
    meta,
  };
}
