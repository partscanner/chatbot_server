/**
 * CSV export utilities for report data.
 */
import { writeFile, mkdir } from 'fs/promises';
import { join, dirname } from 'path';
import dayjs from 'dayjs';

export interface CsvKpiData {
  distinctUsersWhoWrote: number;
  reachedHumanHandoff: number;
  usersWithMoreThanOneInbound: number;
  usersWon: number;
  handoffPercent: number;
  repeatPercent: number;
  winPercent: number;
}

export interface CsvVehiclePartPair {
  createdAt?: Date | string | null;
  plate?: string | null;
  vehicleMake?: string | null;
  vehicleModel?: string | null;
  year?: string | number | null;
  partDescription?: string | null;
}

/**
 * Escape a CSV field value.
 */
function escapeField(value: unknown): string {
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
 */
function toCsv<T extends Record<string, unknown>>(
  data: T[],
  headers: (keyof T)[]
): string {
  const headerRow = headers.map((h) => escapeField(String(h))).join(',');

  const dataRows = data.map((row) =>
    headers.map((h) => escapeField(row[h])).join(',')
  );

  return [headerRow, ...dataRows].join('\n');
}

/**
 * Calculate derived rates safely.
 */
function safeRate(numer: number, denom: number): number {
  if (denom === 0) return 0;
  return numer / denom;
}

/**
 * Write KPIs CSV file.
 */
export async function writeKpisCsv(
  data: {
    distinctUsersWhoWrote: number;
    reachedHumanHandoff: number;
    usersWithMoreThanOneInbound: number;
    usersWon: number;
  },
  filePath: string
): Promise<void> {
  const kpiData: CsvKpiData = {
    distinctUsersWhoWrote: data.distinctUsersWhoWrote,
    reachedHumanHandoff: data.reachedHumanHandoff,
    usersWithMoreThanOneInbound: data.usersWithMoreThanOneInbound,
    usersWon: data.usersWon,
    handoffPercent: safeRate(data.reachedHumanHandoff, data.distinctUsersWhoWrote),
    repeatPercent: safeRate(data.usersWithMoreThanOneInbound, data.distinctUsersWhoWrote),
    winPercent: safeRate(data.usersWon, data.distinctUsersWhoWrote),
  };

  const headers: (keyof CsvKpiData)[] = [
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
 */
export async function writeVehiclePartPairsCsv(
  pairs: CsvVehiclePartPair[],
  filePath: string
): Promise<void> {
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
  ] as const;

  const csv = toCsv(formattedPairs, [...headers]);

  // Ensure directory exists
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, csv, 'utf-8');
}

/**
 * Write all CSV exports.
 */
export async function writeCsvExports(
  metrics: {
    distinctUsersWhoWrote: number;
    reachedHumanHandoff: number;
    usersWithMoreThanOneInbound: number;
    usersWon: number;
    vehiclePartPairs: CsvVehiclePartPair[];
  },
  csvDir: string
): Promise<{ kpisPath: string; pairsPath: string }> {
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

