import { mkdir, readdir, stat } from 'fs/promises';
import { join, resolve } from 'path';
import dayjs from 'dayjs';

const LOG_PREFIX = '[PATHS]';

export interface ReportFileInfo {
  name: string;
  size: number;
  mtime: Date;
}

/**
 * Custom error for path-related issues
 */
export class PathError extends Error {
  constructor(message: string, public readonly context?: Record<string, unknown>) {
    super(message);
    this.name = 'PathError';
  }
}

/**
 * Get the reports output directory from environment.
 * Defaults to './reports' if not set.
 */
export function reportOutDir(): string {
  return process.env.REPORTS_DIR || './reports';
}

/**
 * Alias for reportOutDir (consistency).
 */
export function reportsDir(): string {
  return reportOutDir();
}

/**
 * Generate report filename with timestamp.
 */
export function reportFileName(ts: Date = new Date()): string {
  const timestamp = dayjs(ts).format('YYYYMMDD-HHmm');
  return `whatsapp-report-${timestamp}.xlsx`;
}

/**
 * Alias for reportFileName for consistency.
 */
export function buildReportName(ts?: Date): string {
  return reportFileName(ts);
}

/**
 * Sanitize filename to prevent path traversal and invalid characters.
 * Only allows alphanumeric, dots, underscores, and hyphens.
 * @throws {PathError} if filename contains invalid characters
 */
export function sanitizeFilename(name: string): string {
  // Remove any path separators
  let sanitized = name.replace(/[\\/]/g, '');
  
  // Remove any parent directory references
  sanitized = sanitized.replace(/\.\./g, '');
  
  // Only allow safe characters
  if (!/^[\w.\-]+$/i.test(sanitized)) {
    throw new PathError('Invalid filename: contains disallowed characters', { 
      original: name, 
      sanitized 
    });
  }
  
  return sanitized;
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
 * Ensure the reports directory exists with race-safe logic.
 */
export async function ensureReportsDir(): Promise<void> {
  const dir = reportOutDir();
  try {
    await mkdir(dir, { recursive: true });
    console.log(`${LOG_PREFIX} Ensured directory: ${resolve(dir)}`);
  } catch (err: unknown) {
    // EEXIST is fine (race condition), rethrow others
    if (err instanceof Error && 'code' in err && (err as NodeJS.ErrnoException).code !== 'EEXIST') {
      throw new PathError(`Failed to create reports directory: ${dir}`, { 
        error: (err as Error).message,
        dir 
      });
    }
  }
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
