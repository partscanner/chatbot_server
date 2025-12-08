import express from 'express';
import { createReadStream, statSync } from 'fs';
import { resolve } from 'path';
import { adminAuth } from '../middleware/adminAuth.js';
import { runReport } from '../reports/runner.js';
import {
  reportOutDir,
  ensureReportsDir,
  isValidReportFileName,
  listReports,
  latestReport,
  resolveReportPath,
} from '../reports/paths.js';

const router = express.Router();
const LOG_PREFIX = '[ReportAdmin]';

// ============================================================================
// RATE LIMITING (in-memory, token-based)
// ============================================================================

const rateLimitStore = new Map();
const WINDOW_MS = 60 * 60 * 1000; // 1 hour
const MAX_REQUESTS = 60; // 60 requests per hour

function getRateLimitKey(req) {
  const token = req.headers['x-admin-token'];
  if (token && typeof token === 'string') {
    return `token:${token}`;
  }
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return `ip:${ip}`;
}

function reportsRateLimit(req, res, next) {
  const key = getRateLimitKey(req);
  const now = Date.now();

  let entry = rateLimitStore.get(key);

  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + WINDOW_MS };
    rateLimitStore.set(key, entry);
  }

  entry.count++;

  const remaining = Math.max(0, MAX_REQUESTS - entry.count);
  const resetSeconds = Math.ceil((entry.resetAt - now) / 1000);

  res.setHeader('X-RateLimit-Limit', MAX_REQUESTS.toString());
  res.setHeader('X-RateLimit-Remaining', remaining.toString());
  res.setHeader('X-RateLimit-Reset', Math.ceil(entry.resetAt / 1000).toString());

  if (entry.count > MAX_REQUESTS) {
    console.warn(`${LOG_PREFIX} Rate limit exceeded for ${key}`);
    return res.status(429).json({
      error: 'Too Many Requests',
      message: `Rate limit exceeded. Try again in ${resetSeconds} seconds.`,
      retryAfter: resetSeconds,
    });
  }

  next();
}

// Cleanup expired entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateLimitStore.entries()) {
    if (now >= entry.resetAt) {
      rateLimitStore.delete(key);
    }
  }
}, 5 * 60 * 1000);

// ============================================================================
// VALIDATION HELPERS
// ============================================================================

const VALID_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_DATE_FIELDS = ['createdAt', 'updatedAt'];
const VALID_FORMATS = ['xlsx', 'json'];

function validateDateString(dateStr) {
  if (!dateStr) return true; // Optional
  return VALID_DATE_REGEX.test(dateStr);
}

function validateDateField(field) {
  if (!field) return true; // Optional, has default
  return VALID_DATE_FIELDS.includes(field);
}

function validateFormat(format) {
  if (!format) return true; // Optional, has default
  return VALID_FORMATS.includes(format);
}

// ============================================================================
// ROUTES
// ============================================================================

/**
 * POST /admin/reports/run
 * Trigger report generation manually.
 * Body: {
 *   from?: string (YYYY-MM-DD),
 *   to?: string (YYYY-MM-DD),
 *   dateField?: 'createdAt' | 'updatedAt',
 *   format?: 'xlsx' | 'json',
 *   pairsLimit?: number,
 *   csv?: boolean
 * }
 */
router.post('/run', adminAuth, reportsRateLimit, async (req, res) => {
  try {
    const { from, to, dateField, format, pairsLimit, csv } = req.body || {};

    // Validate inputs
    if (!validateDateString(from)) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Invalid "from" date format. Use YYYY-MM-DD.',
      });
    }

    if (!validateDateString(to)) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Invalid "to" date format. Use YYYY-MM-DD.',
      });
    }

    if (!validateDateField(dateField)) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Invalid "dateField". Use "createdAt" or "updatedAt".',
      });
    }

    if (!validateFormat(format)) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Invalid "format". Use "xlsx" or "json".',
      });
    }

    if (pairsLimit !== undefined && (typeof pairsLimit !== 'number' || pairsLimit < 0)) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Invalid "pairsLimit". Must be a non-negative number.',
      });
    }

    console.log(
      `${LOG_PREFIX} Running report: from=${from || 'none'}, to=${to || 'none'}, ` +
        `format=${format || 'xlsx'}, dateField=${dateField || 'updatedAt'}`
    );

    const result = await runReport({
      from,
      to,
      dateField: dateField || 'updatedAt',
      format: format || 'xlsx',
      pairsLimit: pairsLimit ?? 2000,
      csv: csv === true,
      sendEmail: true,
    });

    console.log(`${LOG_PREFIX} Report completed`);

    // Response depends on format
    if (format === 'json') {
      res.json({
        success: true,
        data: result.data,
      });
    } else {
      res.json({
        success: true,
        filePath: result.filePath,
        fileName: result.fileName,
        emailSent: result.emailSent ?? false,
      });
    }
  } catch (err) {
    console.error(`${LOG_PREFIX} Error running report:`, err);
    res.status(500).json({
      error: 'Internal Server Error',
      message: err.message,
    });
  }
});

/**
 * GET /admin/reports/latest
 * Get metadata of the most recent report file.
 */
router.get('/latest', adminAuth, async (req, res) => {
  try {
    const latest = await latestReport();

    if (!latest) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'No reports found',
      });
    }

    console.log(`${LOG_PREFIX} Latest report: ${latest.name}`);

    res.json({
      name: latest.name,
      size: latest.size,
      mtime: latest.mtime.toISOString(),
    });
  } catch (err) {
    console.error(`${LOG_PREFIX} Error getting latest report:`, err);
    res.status(500).json({
      error: 'Internal Server Error',
      message: err.message,
    });
  }
});

/**
 * GET /admin/reports/list
 * List all available report files.
 */
router.get('/list', adminAuth, async (req, res) => {
  try {
    const reports = await listReports();

    res.json({
      count: reports.length,
      files: reports.map((r) => ({
        name: r.name,
        size: r.size,
        mtime: r.mtime.toISOString(),
      })),
    });
  } catch (err) {
    console.error(`${LOG_PREFIX} Error listing reports:`, err);
    res.status(500).json({
      error: 'Internal Server Error',
      message: err.message,
    });
  }
});

/**
 * GET /admin/reports/download/:file
 * Download a specific report file.
 */
router.get('/download/:file', adminAuth, async (req, res) => {
  try {
    const { file } = req.params;

    // Validate filename strictly (prevents path traversal)
    if (!isValidReportFileName(file)) {
      console.warn(`${LOG_PREFIX} Invalid filename requested: ${file}`);
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Invalid filename. Must match pattern: ^[a-zA-Z0-9._-]+\\.xlsx$',
      });
    }

    await ensureReportsDir();
    const filePath = resolveReportPath(file);

    // Verify file exists
    let stats;
    try {
      stats = statSync(filePath);
    } catch {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Report file not found',
      });
    }

    console.log(`${LOG_PREFIX} Downloading: ${file}`);

    // Security headers
    res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Length', stats.size);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');

    // Stream the file
    const stream = createReadStream(filePath);
    stream.pipe(res);

    stream.on('error', (err) => {
      console.error(`${LOG_PREFIX} Stream error:`, err);
      if (!res.headersSent) {
        res.status(500).json({
          error: 'Internal Server Error',
          message: 'Error streaming file',
        });
      }
    });
  } catch (err) {
    console.error(`${LOG_PREFIX} Error downloading report:`, err);
    res.status(500).json({
      error: 'Internal Server Error',
      message: err.message,
    });
  }
});

export default router;
