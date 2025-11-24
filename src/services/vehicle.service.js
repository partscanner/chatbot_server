/**
 * Vehicle Service - Israeli Government API Integration
 * 
 * Queries vehicle information from data.gov.il using license plate numbers.
 * Matches the exact implementation from the working GOV API project.
 * 
 * Key behaviors:
 * - Uses 'filters' parameter (not 'q') with plate as number
 * - Tries active dataset first, then inactive dataset if configured
 * - Implements retry logic with exponential backoff
 * - Returns standardized VehicleDTO with normalized make/model
 */

import config from '../config/env.js';
import { normalizeMakeModel } from '../utils/normalizeMakeModel.js';

const PLATE_FIELD_NAME = 'mispar_rechev';

/**
 * Builds the GOV API URL with correct query parameters.
 * CRITICAL: Uses 'filters' (not 'q') and plate as number (not string).
 * 
 * @param {string} resourceId - Dataset resource ID
 * @param {string} plate - Normalized plate (7-8 digits)
 * @returns {string} Complete API URL
 */
function buildApiUrl(resourceId, plate) {
  const baseUrl = config.govApi.baseUrl;
  
  // Sanitize: remove non-digits and convert to number
  // This matches the working implementation exactly
  const sanitizedNumber = Number(String(plate).replace(/\D/g, ''));
  
  // Build filters object and JSON-encode it
  // CRITICAL: mispar_rechev must be a number, not a string
  const filters = JSON.stringify({
    [PLATE_FIELD_NAME]: sanitizedNumber
  });
  
  // Build query parameters
  const queryParams = new URLSearchParams({
    resource_id: resourceId,
    filters: filters,
    limit: '1'
  });
  
  return `${baseUrl}?${queryParams.toString()}`;
}

/**
 * Maps raw GOV API record to standardized VehicleDTO.
 * Uses normalizeMakeModel to extract and normalize manufacturer/model.
 * 
 * @param {Object} record - Raw GOV API record
 * @param {string} requestedPlate - Original requested plate number
 * @returns {Object} VehicleDTO
 */
function mapToVehicleDTO(record, requestedPlate) {
  if (!record) {
    return {
      licenseNumber: requestedPlate,
      make: null,  // Using 'make' for backward compatibility
      model: null,
      year: null,
      color: null,
      vin: null,
      engine: null
    };
  }

  // Extract and normalize manufacturer and model
  const { make, model } = normalizeMakeModel({
    tozeret_nm: record.tozeret_nm || record.shem_tozeret,
    kinuy_mishari: record.kinuy_mishari
  });

  // Convert year from string to number
  const year = record.shnat_yitzur 
    ? parseInt(record.shnat_yitzur, 10) || null 
    : null;

  return {
    licenseNumber: record[PLATE_FIELD_NAME] || requestedPlate,
    make: make,  // Using 'make' for backward compatibility with conversation service
    model: model,
    year: year,
    color: record.tzeva_rechev || null,
    vin: record.misgeret || null,
    engine: record.degem_manoa || null
  };
}

/**
 * Calls the GOV API with retry logic and exponential backoff.
 * 
 * @param {string} resourceId - Dataset resource ID
 * @param {string} plate - Normalized plate number
 * @param {number} attempt - Current attempt number (for retry logic)
 * @returns {Promise<{success: boolean, records: Array}>}
 */
async function callGovernmentApiWithRetry(resourceId, plate, attempt = 0) {
  try {
    const url = buildApiUrl(resourceId, plate);
    
    console.log(`[GovApi] ========================================`);
    console.log(`[GovApi] Calling Government API for plate: ${plate}`);
    console.log(`[GovApi] Resource ID: ${resourceId.substring(0, 8)}...`);
    console.log(`[GovApi] URL: ${url}`);
    console.log(`[GovApi] Attempt: ${attempt + 1}`);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), config.govApi.timeoutMs);

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'ChatBot-PartScanner/1.0'
      },
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    console.log(`[GovApi] Response status: ${response.status} ${response.statusText}`);
    console.log(`[GovApi] Response ok: ${response.ok}`);

    if (!response.ok) {
      console.error(`[GovApi] ❌ Non-OK status: ${response.status}`);
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const data = await response.json();
    
    // Log response body (truncated if too large)
    const bodyJson = JSON.stringify(data, null, 2);
    const truncatedBody = bodyJson.length > 1000 ? bodyJson.substring(0, 1000) + '...[TRUNCATED]' : bodyJson;
    console.log(`[GovApi] Response body: ${truncatedBody}`);

    if (data.success === false) {
      console.warn(`[GovApi] ⚠️  Government API returned success=false for plate ${plate}`);
      return { success: false, records: [] };
    }

    const records = data.result?.records || [];
    console.log(`[GovApi] ✅ Found ${records.length} record(s) for plate ${plate}`);
    console.log(`[GovApi] ========================================`);

    return { success: true, records };

  } catch (error) {
    const isTimeout = error.name === 'AbortError';
    const isNetworkError = error.message.includes('fetch') || error.code === 'ECONNREFUSED';
    
    // Determine if we should retry
    const shouldRetry = (isTimeout || isNetworkError) && attempt < config.govApi.retries;
    
    if (shouldRetry) {
      // Exponential backoff: delay = baseDelay * (2 ^ attempt)
      const delayMs = config.govApi.baseDelayMs * Math.pow(2, attempt);
      console.warn(`⚠️  [VehicleService] Retry ${attempt + 1}/${config.govApi.retries} after ${delayMs}ms for plate ${plate}`);
      
      await new Promise(resolve => setTimeout(resolve, delayMs));
      return callGovernmentApiWithRetry(resourceId, plate, attempt + 1);
    }
    
    // Log error details
    if (isTimeout) {
      console.error(`❌ [VehicleService] Timeout after ${config.govApi.timeoutMs}ms (resource: ${resourceId.substring(0, 8)}..., plate: ${plate})`);
    } else {
      console.error(`❌ [VehicleService] Error calling government API (resource: ${resourceId.substring(0, 8)}..., plate: ${plate}): ${error.message}`);
    }
    
    return { success: false, records: [], error: error.message };
  }
}

/**
 * Fetches vehicle information from Israeli government API.
 * Tries active dataset first, then fallback to inactive dataset if configured.
 * 
 * This matches the exact behavior from the working GOV API implementation.
 * 
 * @param {string} plate - Normalized plate (7-8 digits, no spaces/dashes)
 * @returns {Promise<{found: boolean, source: string|null, data: Object, normalizedPlate: string}>}
 */
export async function fetchVehicleByPlate(plate) {
  try {
    // Normalize plate: strip non-digits
    const normalizedPlate = String(plate).replace(/\D/g, '');
    
    console.log(`🚗 [VehicleService] Looking up vehicle for plate ${normalizedPlate} in ACTIVE dataset`);

    // Try active dataset first
    let result = await callGovernmentApiWithRetry(config.govApi.resourceId, normalizedPlate);
    let source = null;

    // Check if found in active dataset
    if (result.success && result.records.length > 0) {
      source = 'active';
      console.log(`✅ [VehicleService] Vehicle found in ACTIVE dataset for plate ${normalizedPlate}`);
    } 
    // Fallback to inactive dataset if configured
    else if (config.govApi.resourceIdInactiveWithData) {
      console.log(`⚠️  [VehicleService] No vehicle found in ACTIVE dataset, trying INACTIVE_WITH_DATA for plate ${normalizedPlate}`);
      result = await callGovernmentApiWithRetry(config.govApi.resourceIdInactiveWithData, normalizedPlate);
      
      if (result.success && result.records.length > 0) {
        source = 'inactive';
        console.log(`✅ [VehicleService] Vehicle found in INACTIVE_WITH_DATA dataset for plate ${normalizedPlate}`);
      }
    }

    // Handle not found case
    if (!result.success || result.records.length === 0) {
      console.log(`❌ [VehicleService] Vehicle not found in any dataset for plate: ${normalizedPlate}`);
      return {
        found: false,
        source: null,
        normalizedPlate,
        data: {
          licenseNumber: normalizedPlate,
          make: null,
          model: null,
          year: null,
          color: null,
          vin: null,
          engine: null
        },
        error: result.error || null
      };
    }

    // Map to DTO
    const record = result.records[0];
    const vehicleData = mapToVehicleDTO(record, normalizedPlate);

    console.log(`✅ [VehicleService] Vehicle lookup complete: ${vehicleData.make} ${vehicleData.model} (${vehicleData.year}) from ${source.toUpperCase()} dataset`);

    return {
      found: true,
      source,
      normalizedPlate,
      data: vehicleData
    };

  } catch (error) {
    console.error(`❌ [VehicleService] Error in fetchVehicleByPlate for plate ${plate}:`, error.message);
    
    const normalizedPlate = String(plate).replace(/\D/g, '');
    
    return {
      found: false,
      source: null,
      normalizedPlate,
      data: {
        licenseNumber: normalizedPlate,
        make: null,
        model: null,
        year: null,
        color: null,
        vin: null,
        engine: null
      },
      error: error.message
    };
  }
}

export default {
  fetchVehicleByPlate
};
