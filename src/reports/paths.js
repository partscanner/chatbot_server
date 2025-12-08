import { mkdir } from 'fs/promises';
import { join } from 'path';
import dayjs from 'dayjs';

/**
 * Generate report filename with timestamp.
 * @param {Date} ts - Timestamp to use (defaults to now)
 * @returns {string} Filename
 */
export function reportFileName(ts = new Date()) {
  const timestamp = dayjs(ts).format('YYYYMMDD-HHmm');
  return `whatsapp-report-${timestamp}.xlsx`;
}

/**
 * Get the reports output directory path.
 * @returns {string} Directory path
 */
export function reportOutDir() {
  return './reports';
}

/**
 * Ensure the reports directory exists.
 * @returns {Promise<void>}
 */
export async function ensureReportsDir() {
  await mkdir(reportOutDir(), { recursive: true });
}

/**
 * Get full report path.
 * @param {string} [fileName] - Optional filename
 * @returns {string} Full path
 */
export function reportFullPath(fileName) {
  return join(reportOutDir(), fileName ?? reportFileName());
}

/**
 * Validate filename to prevent path traversal.
 * Only allows alphanumeric, dots, underscores, and hyphens.
 * @param {string} name - Filename to validate
 * @returns {boolean} True if valid
 */
export function isValidReportFileName(name) {
  return /^[a-z0-9._-]+$/i.test(name) && !name.includes('..');
}

