import config from '../config/env.js';

const PLATE_FIELD_NAME = 'mispar_rechev';
const API_TIMEOUT_MS = 10000;

function buildApiUrl(resourceId, plate) {
  const url = new URL(config.govApi.baseUrl);
  url.searchParams.set('resource_id', resourceId);
  url.searchParams.set('q', `{"${PLATE_FIELD_NAME}":"${plate}"}`);
  url.searchParams.set('limit', '1');
  return url.toString();
}

function parseVehicleData(record) {
  if (!record) {
    return {
      plate: null,
      make: null,
      model: null,
      year: null,
      color: null
    };
  }

  return {
    plate: record[PLATE_FIELD_NAME] || record.mispar_rechev || null,
    make: record.tozeret_nm || record.manufacturer || null,
    model: record.kinuy_mishari || record.model || null,
    year: record.shnat_yitzur || record.year || null,
    color: record.tzeva_rechev || record.color || null
  };
}

async function callGovernmentApi(resourceId, plate) {
  try {
    const url = buildApiUrl(resourceId, plate);
    
    console.log(`🔍 [VehicleService] Calling Government API for plate ${plate} (resource: ${resourceId.substring(0, 8)}...)`);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      },
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      console.error(`❌ [VehicleService] Error calling government API (resource: ${resourceId.substring(0, 8)}..., plate: ${plate}): ${response.status} ${response.statusText}`);
      return { success: false, records: [] };
    }

    const data = await response.json();

    if (data.success === false) {
      console.warn(`⚠️  [VehicleService] Government API returned success=false for plate ${plate}`);
      return { success: false, records: [] };
    }

    const records = data.result?.records || [];
    console.log(`✅ [VehicleService] Government API response: ${records.length} record(s) found for plate ${plate}`);

    return { success: true, records };

  } catch (error) {
    if (error.name === 'AbortError') {
      console.error(`❌ [VehicleService] Error calling government API (resource: ${resourceId.substring(0, 8)}..., plate: ${plate}): Timeout after ${API_TIMEOUT_MS}ms`);
    } else {
      console.error(`❌ [VehicleService] Error calling government API (resource: ${resourceId.substring(0, 8)}..., plate: ${plate}): ${error.message}`);
    }
    return { success: false, records: [] };
  }
}

/**
 * Fetches vehicle information from Israeli government API.
 * Tries active dataset first, then fallback to inactive dataset if configured.
 * 
 * @param {string} plate - Normalized plate (7-8 digits, no spaces/dashes)
 * @returns {Promise<{found: boolean, source: string|null, raw: object|null, data: object}>}
 */
export async function fetchVehicleByPlate(plate) {
  try {
    console.log(`🚗 [VehicleService] Looking up vehicle for plate ${plate} in ACTIVE dataset`);

    let result = await callGovernmentApi(config.govApi.resourceId, plate);
    let source = null;

    if (result.success && result.records.length > 0) {
      source = 'active';
      console.log(`✅ [VehicleService] Vehicle found in ACTIVE dataset for plate ${plate}`);
    } else if (!result.success || result.records.length === 0) {
      if (config.govApi.resourceIdInactiveWithData) {
        console.log(`⚠️  [VehicleService] No vehicle found in ACTIVE dataset, trying INACTIVE_WITH_DATA for plate ${plate}`);
        result = await callGovernmentApi(config.govApi.resourceIdInactiveWithData, plate);
        
        if (result.success && result.records.length > 0) {
          source = 'inactive';
          console.log(`✅ [VehicleService] Vehicle found in INACTIVE_WITH_DATA dataset for plate ${plate}`);
        }
      } else {
        console.log('ℹ️  [VehicleService] No fallback dataset configured (GOV_RESOURCE_ID_INACTIVE_WITH_DATA not set)');
      }
    }

    if (!result.success || result.records.length === 0) {
      console.log(`❌ [VehicleService] Vehicle not found in any dataset for plate: ${plate}`);
      return {
        found: false,
        source: null,
        raw: null,
        data: {
          plate,
          make: null,
          model: null,
          year: null,
          color: null
        }
      };
    }

    const record = result.records[0];
    const vehicleData = parseVehicleData(record);

    console.log(`✅ [VehicleService] Vehicle lookup complete: ${vehicleData.make} ${vehicleData.model} (${vehicleData.year}) from ${source.toUpperCase()} dataset`);

    return {
      found: true,
      source,
      raw: record,
      data: vehicleData
    };

  } catch (error) {
    console.error(`❌ [VehicleService] Error in fetchVehicleByPlate for plate ${plate}:`, error.message);
    return {
      found: false,
      source: null,
      raw: null,
      data: {
        plate,
        make: null,
        model: null,
        year: null,
        color: null
      }
    };
  }
}

export default {
  fetchVehicleByPlate
};

