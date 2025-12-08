import { mkdir, readdir, stat } from 'fs/promises';
import { join, resolve } from 'path';
import dayjs from 'dayjs';

const LOG_PREFIX = '[PATHS]';

/**
 * Custom error for path-related issues
 */
export class PathError extends Error {
  constructor(message, context) {
    super(message);
    this.name = 'PathError';
    this.context = context;
  }
}

/**
 * Get the reports output directory from environment.
 * Defaults to './reports' if not set.
 * @returns {string} Directory path
 */
export function reportOutDir() {
  return process.env.REPORTS_DIR || './reports';
}

/**
 * Alias for reportOutDir (consistency).
 * @returns {string} Directory path
 */
export function reportsDir() {
  return reportOutDir();
}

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
 * Alias for reportFileName for consistency.
 * @param {Date} [ts] - Timestamp to use
 * @returns {string} Filename
 */
export function buildReportName(ts) {
  return reportFileName(ts);
}

/**
 * Sanitize filename to prevent path traversal and invalid characters.
 * Only allows alphanumeric, dots, underscores, and hyphens.
 * @param {string} name - Filename to sanitize
 * @returns {string} Sanitized filename
 * @throws {PathError} if filename contains invalid characters
 */
export function sanitizeFilename(name) {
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
 * @param {string} name - Filename to validate
 * @returns {boolean} True if valid
 */
export function isValidReportFileName(name) {
  return (
    /^[a-zA-Z0-9._-]+\.xlsx$/.test(name) &&
    !name.includes('..') &&
    !name.includes('/') &&
    !name.includes('\\')
  );
}

/**
 * Ensure the reports directory exists with race-safe logic.
 * @returns {Promise<void>}
 */
export async function ensureReportsDir() {
  const dir = reportOutDir();
  try {
    await mkdir(dir, { recursive: true });
    console.log(`${LOG_PREFIX} Ensured directory: ${resolve(dir)}`);
  } catch (err) {
    // EEXIST is fine (race condition), rethrow others
    if (err.code !== 'EEXIST') {
      throw new PathError(`Failed to create reports directory: ${dir}`, { 
        error: err.message,
        dir 
      });
    }
  }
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
 * Resolve absolute path for a report file.
 * @param {string} name - Filename
 * @returns {string} Absolute path
 */
export function resolveReportPath(name) {
  return resolve(join(reportOutDir(), name));
}

/**
 * List all report files sorted by mtime descending.
 * @returns {Promise<Array<{name: string, size: number, mtime: Date}>>}
 */
export async function listReports() {
  await ensureReportsDir();
  const dir = reportOutDir();
  const absDir = resolve(dir);

  let files;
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
  const fileInfos = [];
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
 * @returns {Promise<{name: string, size: number, mtime: Date} | null>}
 */
export async function latestReport() {
  const reports = await listReports();
  return reports.length > 0 ? reports[0] : null;
}
