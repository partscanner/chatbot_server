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
    return {
      status: 'no_results',
      results: [],
      urls: [],
      resultsCount: 0,
      errorCode: null,
      errorMessage: null,
      normalized,
      customerNotified: true,
      customerMessageKey: 'NO_RESULTS_HUMAN_FOLLOWUP',
      customerMessageText: 'No hemos encontrado el articulo deseado para tu auto pero un agente humano lo buscara a mano para ti. Aguarda unos minutos por favor.',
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
  
  // Extract URLs from results
  const urls = (n8nResponse.results || []).map(r => r.url).filter(Boolean);
  
  console.log(`[PreHandoff][rid:${rid}] ✅ n8n response received:`);
  console.log(`[PreHandoff][rid:${rid}]    Success: ${n8nResponse.success}`);
  console.log(`[PreHandoff][rid:${rid}]    Results count: ${n8nResponse.results?.length || 0}`);
  console.log(`[PreHandoff][rid:${rid}]    URLs count: ${urls.length}`);
  console.log(`[PreHandoff][rid:${rid}]    Duration: ${totalDuration}ms`);
  console.log(`[PreHandoff][rid:${rid}]    Error code: ${n8nResponse.errorCode || 'none'}`);
  
  // Classify outcome with enhanced data
  const outcome = classifyOutcome(n8nResponse, requestId, totalDuration, normalized);
  
  console.log(`[PreHandoff][rid:${rid}] 📊 Pre-handoff outcome: ${outcome.status}`);
  if (outcome.customerNotified) {
    console.log(`[PreHandoff][rid:${rid}] 💬 Customer message: ${outcome.customerMessageKey}`);
  }
  
  return outcome;
}

/**
 * Build normalized payload using Report translation pipeline.
 * 
 * Returns clean English text for searchline and car_type, suitable for n8n/SerpApi.
 * 
 * Pipeline:
 * - Part: translatePart() - dict → cache → provider → fallback
 * - Make: translateMake() - dict → cache → provider → fallback (title-case)
 * - Model: normalizeModel() - Hebrew passthrough, Latin title-case
 * 
 * @param {Object} user - User model instance
 * @param {string} partDescription - Part description from user
 * @returns {Promise<Object>} { searchline, car_type }
 */
async function buildNormalizedPayload(user, partDescription) {
  // Translate part description to English using Report pipeline
  const searchline = await translatePart(normalizeSpaces(partDescription));
  
  // Extract vehicle info
  const rawMake = user.lastVehicle?.make || 'UNKNOWN';
  const rawModel = user.lastVehicle?.model || '';
  const year = user.lastVehicle?.year;
  
  // Translate make to English using Report pipeline
  const make = await translateMake(normalizeSpaces(rawMake));
  
  // Normalize model (Hebrew kept as-is, Latin title-cased)
  const model = rawModel ? await normalizeModel(normalizeSpaces(rawModel)) : '';
  
  // Build car_type as "Make Model Year"
  const parts = [make];
  if (model) parts.push(model);
  if (year) parts.push(String(year));
  
  const car_type = parts.join(' ');
  
  return {
    searchline: searchline || partDescription.trim(),
    car_type: car_type || 'UNKNOWN'
  };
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
 * @returns {Object} Classified outcome
 */
function classifyOutcome(n8nResponse, requestId, totalDurationMs, normalized) {
  const timestamp = new Date().toISOString();
  const resultsCount = n8nResponse.results?.length || 0;
  const urls = (n8nResponse.results || []).map(r => r.url).filter(Boolean);
  const urlsCount = urls.length;
  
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
      customerMessageKey: 'NO_RESULTS_HUMAN_FOLLOWUP',
      customerMessageText: 'No hemos encontrado el articulo deseado para tu auto pero un agente humano lo buscara a mano para ti. Aguarda unos minutos por favor.',
      meta,
    };
  }
  
  // NO_RESULTS case (success but no results or no URLs)
  if (resultsCount === 0 || urlsCount === 0) {
    return {
      status: 'no_results',
      results: n8nResponse.results || [],
      urls,
      resultsCount,
      errorCode: null,
      errorMessage: null,
      normalized,
      customerNotified: true,
      customerMessageKey: 'NO_RESULTS_HUMAN_FOLLOWUP',
      customerMessageText: 'No hemos encontrado el articulo deseado para tu auto pero un agente humano lo buscara a mano para ti. Aguarda unos minutos por favor.',
      meta,
    };
  }
  
  // Success with results and URLs
  return {
    status: 'success_with_results',
    results: n8nResponse.results.slice(0, 3), // Max 3 results
    urls: urls.slice(0, 3),
    resultsCount: Math.min(resultsCount, 3),
    errorCode: null,
    errorMessage: null,
    normalized,
    customerNotified: false,
    customerMessageKey: null,
    customerMessageText: null,
    meta,
  };
}
