import { mkdir, readdir, stat } from 'fs/promises';
import { join, resolve } from 'path';
import dayjs from 'dayjs';

export interface ReportFileInfo {
  name: string;
  size: number;
  mtime: Date;
}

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
 * Alias for reportOutDir (consistency).
 */
export function reportsDir(): string {
  return reportOutDir();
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
 * Resolve absolute path for a report file.
 */
export function resolveReportPath(name: string): string {
  return resolve(join(reportOutDir(), name));
}

/**
 * Validate filename to prevent path traversal.
 * Only allows alphanumeric, dots, underscores, and hyphens.
 */
export function isValidReportFileName(name: string): boolean {
  // Must match pattern and not contain path separators or traversal
  return (
    /^[a-zA-Z0-9._-]+\.xlsx$/.test(name) &&
    !name.includes('..') &&
    !name.includes('/') &&
    !name.includes('\\')
  );
}

/**
 * List all report files sorted by mtime descending.
 */
export async function listReports(): Promise<ReportFileInfo[]> {
  await ensureReportsDir();
  const dir = reportOutDir();
  const absDir = resolve(dir);

  let files: string[];
  try {
    files = await readdir(absDir);
  } catch {
    return [];
  }

  // Filter to xlsx files only
  const xlsxFiles = files.filter(
    (f) => f.endsWith('.xlsx') && isValidReportFileName(f)
  );

  // Get stats for each file
  const fileInfos: ReportFileInfo[] = [];
  for (const name of xlsxFiles) {
    try {
      const fullPath = join(absDir, name);
      const stats = await stat(fullPath);
      fileInfos.push({
        name,
        size: stats.size,
        mtime: stats.mtime,
      });
    } catch {
      // Skip files we can't stat
    }
  }

  // Sort by mtime descending (newest first)
  fileInfos.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());

  return fileInfos;
}

/**
 * Get the most recent report file, or null if none exist.
 */
export async function latestReport(): Promise<ReportFileInfo | null> {
  const reports = await listReports();
  return reports.length > 0 ? reports[0] : null;
}
