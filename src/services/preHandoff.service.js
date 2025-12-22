/**
 * Pre-Handoff Service
 * 
 * Orchestrates the pre-handoff automation (n8n parts search) before creating
 * the human handoff conversation.
 * 
 * Key responsibilities:
 * - Normalize user/vehicle data into n8n payload
 * - Call n8n client (never throws)
 * - Return structured outcome with status classification
 * 
 * Status values:
 * - success_with_results: n8n returned 1-3 results
 * - success_empty: n8n succeeded but returned 0 results
 * - failed: n8n call failed (timeout/network/invalid response/etc)
 * - disabled: n8n integration is disabled in config
 */

import { searchParts } from '../integrations/n8n/index.js';
import config from '../config/runtimeEnv.js';
import { shortId } from '../utils/requestId.js';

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
  
  // Check if n8n is enabled
  if (!config.n8n) {
    console.log(`[PreHandoff][rid:${rid}] n8n integration is disabled, skipping`);
    return {
      status: 'disabled',
      results: [],
      errorCode: 'DISABLED', // Phase 2 Patch: Explicit DISABLED code
      errorMessage: null,
      meta: {
        requestId: requestId || undefined,
        durationMs: Date.now() - startTime,
        timestamp: new Date().toISOString(),
      },
    };
  }
  
  // Build n8n request payload
  const payload = buildN8nPayload(user, partDescription, requestId);
  
  console.log(`[PreHandoff][rid:${rid}] Calling n8n with payload:`, {
    vehicle: payload.vehicle,
    part: payload.part,
    language: payload.language,
  });
  
  // Call n8n (never throws, always returns normalized response)
  const n8nResponse = await searchParts(payload, requestId);
  
  console.log(`[PreHandoff][rid:${rid}] n8n response:`, {
    success: n8nResponse.success,
    resultsCount: n8nResponse.results?.length || 0,
    errorCode: n8nResponse.errorCode,
    durationMs: n8nResponse.meta?.durationMs,
    attempts: n8nResponse.meta?.attempts,
  });
  
  // Classify outcome
  const outcome = classifyOutcome(n8nResponse, requestId, Date.now() - startTime);
  
  console.log(`[PreHandoff][rid:${rid}] Pre-handoff outcome: ${outcome.status}`);
  
  return outcome;
}

/**
 * Build n8n request payload from user data.
 * 
 * @param {Object} user - User model
 * @param {string} partDescription - Part description
 * @param {string} [requestId] - Request ID
 * @returns {Object} n8n payload
 */
function buildN8nPayload(user, partDescription, requestId) {
  // Extract vehicle info from user's last vehicle (if available)
  const vehicle = {
    make: user.lastVehicle?.make || 'UNKNOWN',
    model: user.lastVehicle?.model || 'UNKNOWN',
    year: user.lastVehicle?.year,
  };
  
  // Build payload
  return {
    vehicle,
    part: partDescription.trim(),
    language: user.language || 'he',
    metadata: {
      requestId: requestId || undefined,
      phone: user.phone,
      plate: user.lastPlate,
    },
  };
}

/**
 * Classify n8n response into structured outcome.
 * 
 * Phase 2 Patch: Enforce consistency rules between status and errorCode.
 * 
 * Rules:
 * - success_with_results / success_empty: errorCode/errorMessage must be null
 * - failed: errorCode is required
 * - disabled: errorCode must be "DISABLED"
 * 
 * @param {Object} n8nResponse - Response from n8n client
 * @param {string} [requestId] - Request ID
 * @param {number} totalDurationMs - Total duration from start
 * @returns {Object} Classified outcome
 */
function classifyOutcome(n8nResponse, requestId, totalDurationMs) {
  const timestamp = new Date().toISOString();
  
  // Failed case
  if (!n8nResponse.success) {
    return {
      status: 'failed',
      results: [],
      errorCode: n8nResponse.errorCode || 'UNKNOWN', // Ensure errorCode exists
      errorMessage: n8nResponse.errorMessage || null,
      meta: {
        requestId: requestId || undefined,
        durationMs: totalDurationMs,
        attempts: n8nResponse.meta?.attempts || 0,
        timestamp,
      },
    };
  }
  
  // Success with results
  if (n8nResponse.results && n8nResponse.results.length > 0) {
    return {
      status: 'success_with_results',
      results: n8nResponse.results.slice(0, 3), // Max 3 results
      errorCode: null, // Phase 2 Patch: Explicit null for success
      errorMessage: null,
      meta: {
        requestId: requestId || undefined,
        durationMs: totalDurationMs,
        attempts: n8nResponse.meta?.attempts || 1,
        timestamp,
      },
    };
  }
  
  // Success but empty results
  return {
    status: 'success_empty',
    results: [],
    errorCode: null, // Phase 2 Patch: Explicit null for success
    errorMessage: null,
    meta: {
      requestId: requestId || undefined,
      durationMs: totalDurationMs,
      attempts: n8nResponse.meta?.attempts || 1,
      timestamp,
    },
  };
}

export default {
  executePreHandoff,
};

