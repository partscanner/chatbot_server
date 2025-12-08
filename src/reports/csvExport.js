/**
 * CSV export utilities for report data.
 */
import { writeFile, mkdir } from 'fs/promises';
import { join, dirname } from 'path';
import dayjs from 'dayjs';

/**
 * Escape a CSV field value.
 * @param {*} value - Value to escape
 * @returns {string}
 */
function escapeField(value) {
  if (value === null || value === undefined) {
    return '';
  }

  let str = String(value);

  // If contains comma, newline, or quote, wrap in quotes and escape internal quotes
  if (str.includes(',') || str.includes('\n') || str.includes('"')) {
    str = '"' + str.replace(/"/g, '""') + '"';
  }

  return str;
}

/**
 * Convert array of objects to CSV string.
 * @param {Array<Object>} data - Data rows
 * @param {Array<string>} headers - Column headers
 * @returns {string}
 */
function toCsv(data, headers) {
  const headerRow = headers.map((h) => escapeField(String(h))).join(',');

  const dataRows = data.map((row) =>
    headers.map((h) => escapeField(row[h])).join(',')
  );

  return [headerRow, ...dataRows].join('\n');
}

/**
 * Calculate derived rates safely.
 * @param {number} numer - Numerator
 * @param {number} denom - Denominator
 * @returns {number}
 */
function safeRate(numer, denom) {
  if (denom === 0) return 0;
  return numer / denom;
}

/**
 * Write KPIs CSV file.
 * @param {Object} data - KPI data
 * @param {string} filePath - Output path
 * @returns {Promise<void>}
 */
export async function writeKpisCsv(data, filePath) {
  const kpiData = {
    distinctUsersWhoWrote: data.distinctUsersWhoWrote,
    reachedHumanHandoff: data.reachedHumanHandoff,
    usersWithMoreThanOneInbound: data.usersWithMoreThanOneInbound,
    usersWon: data.usersWon,
    handoffPercent: safeRate(data.reachedHumanHandoff, data.distinctUsersWhoWrote),
    repeatPercent: safeRate(data.usersWithMoreThanOneInbound, data.distinctUsersWhoWrote),
    winPercent: safeRate(data.usersWon, data.distinctUsersWhoWrote),
  };

  const headers = [
    'distinctUsersWhoWrote',
    'reachedHumanHandoff',
    'usersWithMoreThanOneInbound',
    'usersWon',
    'handoffPercent',
    'repeatPercent',
    'winPercent',
  ];

  const csv = toCsv([kpiData], headers);

  // Ensure directory exists
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, csv, 'utf-8');
}

/**
 * Write vehicle-part pairs CSV file.
 * @param {Array<Object>} pairs - Vehicle-part pairs
 * @param {string} filePath - Output path
 * @returns {Promise<void>}
 */
export async function writeVehiclePartPairsCsv(pairs, filePath) {
  // Transform dates to ISO strings
  const formattedPairs = pairs.map((p) => ({
    createdAt: p.createdAt
      ? dayjs(p.createdAt).format('YYYY-MM-DD HH:mm:ss')
      : '',
    plate: p.plate ?? '',
    vehicleMake: p.vehicleMake ?? '',
    vehicleModel: p.vehicleModel ?? '',
    year: p.year ?? '',
    partDescription: p.partDescription ?? '',
  }));

  const headers = [
    'createdAt',
    'plate',
    'vehicleMake',
    'vehicleModel',
    'year',
    'partDescription',
  ];

  const csv = toCsv(formattedPairs, headers);

  // Ensure directory exists
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, csv, 'utf-8');
}

/**
 * Write all CSV exports.
 * @param {Object} metrics - Report metrics
 * @param {string} csvDir - Output directory
 * @returns {Promise<{kpisPath: string, pairsPath: string}>}
 */
export async function writeCsvExports(metrics, csvDir) {
  const kpisPath = join(csvDir, 'kpis.csv');
  const pairsPath = join(csvDir, 'vehicle_part_pairs.csv');

  await Promise.all([
    writeKpisCsv(
      {
        distinctUsersWhoWrote: metrics.distinctUsersWhoWrote,
        reachedHumanHandoff: metrics.reachedHumanHandoff,
        usersWithMoreThanOneInbound: metrics.usersWithMoreThanOneInbound,
        usersWon: metrics.usersWon,
      },
      kpisPath
    ),
    writeVehiclePartPairsCsv(metrics.vehiclePartPairs, pairsPath),
  ]);

  return { kpisPath, pairsPath };
}

