import { mkdir } from 'fs/promises';
import { join } from 'path';
import dayjs from 'dayjs';

/**
 * Generate report filename with timestamp.
 */
export function reportFileName(ts: Date = new Date()): string {
  const timestamp = dayjs(ts).format('YYYYMMDD-HHmm');
  return `whatsapp-report-${timestamp}.xlsx`;
}

/**
 * Get the reports output directory path.
 */
export function reportOutDir(): string {
  return './reports';
}

/**
 * Ensure the reports directory exists.
 */
export async function ensureReportsDir(): Promise<void> {
  await mkdir(reportOutDir(), { recursive: true });
}

/**
 * Get full report path.
 */
export function reportFullPath(fileName?: string): string {
  return join(reportOutDir(), fileName ?? reportFileName());
}

/**
 * Validate filename to prevent path traversal.
 * Only allows alphanumeric, dots, underscores, and hyphens.
 */
export function isValidReportFileName(name: string): boolean {
  return /^[a-z0-9._-]+$/i.test(name) && !name.includes('..');
}

