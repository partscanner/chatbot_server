// Uses 'filters' parameter with plate as numeric value (Gov API requirement)

import config from '../config/env.js';
import { normalizeMakeModel } from '../utils/normalizeMakeModel.js';

const PLATE_FIELD_NAME = 'mispar_rechev';

function buildApiUrl(resourceId, plate) {
  const baseUrl = config.govApi.baseUrl;
  const sanitizedNumber = Number(String(plate).replace(/\D/g, ''));
  
  const filters = JSON.stringify({
    [PLATE_FIELD_NAME]: sanitizedNumber
  });
  
  const queryParams = new URLSearchParams({
    resource_id: resourceId,
    filters: filters,
    limit: '1'
  });
  
  return `${baseUrl}?${queryParams.toString()}`;
}

function mapToVehicleDTO(record, requestedPlate) {
  if (!record) {
    return {
      licenseNumber: requestedPlate,
      make: null,
      model: null,
      year: null,
      color: null,
      vin: null,
      engine: null
    };
  }

  const { make, model } = normalizeMakeModel({
    tozeret_nm: record.tozeret_nm || record.shem_tozeret,
    kinuy_mishari: record.kinuy_mishari
  });

  const year = record.shnat_yitzur 
    ? parseInt(record.shnat_yitzur, 10) || null 
    : null;

  return {
    licenseNumber: requestedPlate,
    make,
    model,
    year,
    color: record.tzeva_rechev || null,
    vin: record.misgeret || null,
    engine: record.degem_manoa || null
  };
}

async function fetchFromDataset(resourceId, plate, retries = 2, delay = 300) {
  const url = buildApiUrl(resourceId, plate);
  let lastError = null;

  for (let attempt = 1; attempt <= retries + 1; attempt++) {
    try {
      console.log(`🚗 [GovAPI] Attempt ${attempt}/${retries + 1} - Dataset: ${resourceId}, Plate: ${plate}`);
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'PartScannerBot/1.0'
        },
        timeout: 8000
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      
      if (data.success === false) {
        console.warn(`⚠️  [GovAPI] API returned success=false for plate ${plate}`);
        console.warn(`⚠️  [GovAPI] Error: ${JSON.stringify(data.error)}`);
        return null;
      }

      if (data.result && data.result.records && data.result.records.length > 0) {
        console.log(`✅ [GovAPI] Found vehicle: ${plate}`);
        return data.result.records[0];
      }

      console.log(`📭 [GovAPI] No records found for plate ${plate} in dataset ${resourceId}`);
      return null;

    } catch (error) {
      lastError = error;
      console.error(`❌ [GovAPI] Attempt ${attempt} failed: ${error.message}`);
      
      if (attempt <= retries) {
        const waitTime = delay * Math.pow(2, attempt - 1);
        console.log(`⏳ [GovAPI] Waiting ${waitTime}ms before retry...`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
      }
    }
  }

  console.error(`❌ [GovAPI] All attempts failed for plate ${plate}. Last error: ${lastError?.message}`);
  throw lastError || new Error('Unknown error during vehicle fetch');
}

/**
 * Fetch vehicle by plate with stable return shape
 * 
 * @param {string} plate - License plate number (7-8 digits)
 * @returns {Promise<{found: boolean, vehicle: VehicleDTO|null}>}
 * - found: true if vehicle exists in gov database
 * - vehicle: VehicleDTO with vehicle data (or null if not found)
 */
export async function fetchVehicleByPlate(plate) {
  if (!plate || String(plate).trim().length < 6) {
    throw new Error('Invalid license plate: must be at least 6 digits');
  }

  const cleanPlate = String(plate).trim();

  try {
    console.log(`🚗 [GovAPI] Fetching vehicle info for plate: ${cleanPlate}`);
    
    let record = await fetchFromDataset(
      config.govApi.activeResourceId,
      cleanPlate,
      config.govApi.retries,
      config.govApi.retryDelay
    );

    if (!record && config.govApi.inactiveResourceId) {
      console.log(`🔄 [GovAPI] Plate ${cleanPlate} not found in active dataset, trying inactive...`);
      record = await fetchFromDataset(
        config.govApi.inactiveResourceId,
        cleanPlate,
        config.govApi.retries,
        config.govApi.retryDelay
      );
    }

    const vehicleDTO = mapToVehicleDTO(record, cleanPlate);

    if (!record) {
      console.log(`📭 [GovAPI] No vehicle found for plate ${cleanPlate} in any dataset`);
      return {
        found: false,
        vehicle: vehicleDTO  // DTO with null fields
      };
    }

    console.log(`✅ [GovAPI] Vehicle found: ${vehicleDTO.make} ${vehicleDTO.model}`);
    return {
      found: true,
      vehicle: vehicleDTO
    };

  } catch (error) {
    console.error(`❌ [GovAPI] Failed to fetch vehicle info for plate ${cleanPlate}:`, error.message);
    throw error;
  }
}

/**
 * Get vehicle info (backward compatibility wrapper)
 * 
 * @deprecated Use fetchVehicleByPlate for new code (returns stable shape with found flag)
 * @param {string} plate - License plate number
 * @returns {Promise<VehicleDTO>} Vehicle DTO (with null fields if not found)
 */
export async function getVehicleInfo(plate) {
  const { vehicle } = await fetchVehicleByPlate(plate);
  return vehicle;
}

export default {
  getVehicleInfo,
  fetchVehicleByPlate
};
