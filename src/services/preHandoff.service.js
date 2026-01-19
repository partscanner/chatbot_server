import { searchParts } from '../integrations/n8n/index.js';
import config from '../config/runtimeEnv.js';
import { shortId } from '../utils/requestId.js';
import { translateMake, translatePart, normalizeModel } from '../reports/i18n/translator.js';
import { normalizeSpaces } from '../reports/i18n/normalize.js';
import { getMessage } from '../i18n/index.js';

// Never throws - always returns normalized outcome
export async function executePreHandoff(user, partDescription, requestId = null) {
  const rid = shortId(requestId);
  const startTime = Date.now();
  
  console.log(`[PreHandoff][rid:${rid}] Executing pre-handoff automation for user: ${user.phone}`);
  
  // DEV-only: forced NO_RESULTS scenario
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
  
  const normalized = await buildNormalizedPayload(user, partDescription);
  
  console.log(`[PreHandoff][rid:${rid}] 📝 Normalized payload (Report pipeline):`);
  console.log(`[PreHandoff][rid:${rid}]    searchline: "${normalized.searchline}"`);
  console.log(`[PreHandoff][rid:${rid}]    car_type: "${normalized.car_type}"`);
  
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
  
  const payload = {
    searchline: normalized.searchline,
    car_type: normalized.car_type
  };
  
  console.log(`[PreHandoff][rid:${rid}] 🚀 Calling n8n webhook:`);
  console.log(`[PreHandoff][rid:${rid}]    URL: ${config.n8n.webhookUrl}`);
  console.log(`[PreHandoff][rid:${rid}]    Payload: ${JSON.stringify(payload)}`);
  console.log(`[PreHandoff][rid:${rid}]    Timeout: ${config.n8n.timeoutMs}ms`);
  console.log(`[PreHandoff][rid:${rid}]    Auth: ${config.n8n.authToken ? '***configured***' : 'none'}`);
  
  const n8nResponse = await searchParts(payload, requestId);
  
  const totalDuration = Date.now() - startTime;
  
  console.log(`[PreHandoff][rid:${rid}] ✅ n8n response received:`);
  console.log(`[PreHandoff][rid:${rid}]    Success: ${n8nResponse.success}`);
  console.log(`[PreHandoff][rid:${rid}]    URLs count: ${n8nResponse.urls?.length || 0}`);
  console.log(`[PreHandoff][rid:${rid}]    Count: ${n8nResponse.count || 0}`);
  console.log(`[PreHandoff][rid:${rid}]    Duration: ${totalDuration}ms`);
  console.log(`[PreHandoff][rid:${rid}]    Error code: ${n8nResponse.errorCode || 'none'}`);
  
  const outcome = classifyOutcome(n8nResponse, requestId, totalDuration, normalized, user.language || 'he');
  
  console.log(`[PreHandoff][rid:${rid}] 📊 Pre-handoff outcome: ${outcome.status}`);
  if (outcome.customerNotified) {
    console.log(`[PreHandoff][rid:${rid}] 💬 Customer message (${user.language || 'he'}): ${outcome.customerMessageKey}`);
  }
  
  return outcome;
}

// Uses Report translation pipeline with aggressive Hebrew removal
// CRITICAL: car_type must not contain Hebrew - n8n/SerpApi requirement
async function buildNormalizedPayload(user, partDescription) {
  const searchline = await translatePart(normalizeSpaces(partDescription));
  
  const rawMake = user.lastVehicle?.make || 'UNKNOWN';
  const rawModel = user.lastVehicle?.model || '';
  const year = user.lastVehicle?.year;
  const makeEn = user.lastVehicle?.makeEn;
  const modelEn = user.lastVehicle?.modelEn;
  
  console.log(`[PreHandoff] 📝 Vehicle data: make="${rawMake}", model="${rawModel}", year=${year}`);
  console.log(`[PreHandoff] 📝 Vehicle EN fields: makeEn="${makeEn || 'N/A'}", modelEn="${modelEn || 'N/A'}"`);
  
  let make = makeEn || await translateMake(normalizeSpaces(rawMake));
  
  // If make contains Hebrew, retry with first word only (strips location suffixes)
  if (hasHebrew(make)) {
    console.log(`[PreHandoff] ⚠️  Make contains Hebrew after translateMake: "${make}"`);
    const makeClean = rawMake.split(/\s+/)[0] || rawMake;
    console.log(`[PreHandoff] 🔄 Retrying translateMake with first word only: "${makeClean}"`);
    make = await translateMake(normalizeSpaces(makeClean));
  }
  
  // Final fallback: strip non-ASCII if still Hebrew
  if (hasHebrew(make)) {
    console.log(`[PreHandoff] ⚠️  Make STILL contains Hebrew after retry, stripping non-ASCII: "${make}"`);
    make = make.replace(/[^\x00-\x7F\s]/g, '').trim() || 'UNKNOWN';
    console.log(`[PreHandoff] 🔄 After stripping: "${make}"`);
  }
  
  let model = modelEn || (rawModel ? await normalizeModel(normalizeSpaces(rawModel)) : '');
  
  // Strip Hebrew from model (better empty than Hebrew for n8n)
  if (hasHebrew(model)) {
    console.log(`[PreHandoff] ⚠️  Model contains Hebrew, stripping: "${model}"`);
    model = model.replace(/[^\x00-\x7F\s]/g, '').trim();
    if (!model) {
      model = '';
    }
  }
  
  const parts = [make];
  if (model) parts.push(model);
  if (year) parts.push(String(year));
  
  const car_type = parts.join(' ');
  
  console.log(`[PreHandoff] ✅ Normalized car_type: "${car_type}"`);
  
  // Final safety check: NO Hebrew in car_type
  if (hasHebrew(car_type)) {
    console.error(`[PreHandoff] ❌ CRITICAL: car_type still contains Hebrew! Using fallback: "${car_type}"`);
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

function hasHebrew(text) {
  return /[\u0590-\u05FF]/.test(text);
}

function classifyOutcome(n8nResponse, requestId, totalDurationMs, normalized, lang = 'he') {
  const timestamp = new Date().toISOString();
  
  const urls = n8nResponse.urls || [];
  const count = n8nResponse.count || 0;
  const urlsCount = urls.length;
  const results = n8nResponse.results || [];
  
  const noResultsMessage = getMessage(lang, 'noResultsHumanFollowup', {});
  
  const meta = {
    requestId: requestId || undefined,
    durationMs: totalDurationMs,
    attempts: n8nResponse.meta?.attempts || 0,
    timestamp,
  };
  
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
  
  const hasResults = urlsCount > 0 || count > 0;
  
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
  
  return {
    status: 'success_with_results',
    results: results.slice(0, 3),
    urls: urls.slice(0, 3),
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
