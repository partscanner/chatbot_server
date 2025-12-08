import express from 'express';
import { createReadStream, statSync, readdirSync } from 'fs';
import { join, resolve } from 'path';
import { adminAuth } from '../middleware/adminAuth.js';
import { runReport } from '../reports/runner.js';
import { reportOutDir, ensureReportsDir, isValidReportFileName } from '../reports/paths.js';

const router = express.Router();
const LOG_PREFIX = '[ReportAdmin]';

// In-process throttle for POST /run
let lastRunTime = 0;
const RUN_COOLDOWN_MS = 60 * 1000; // 60 seconds

/**
 * POST /admin/reports/run
 * Trigger report generation manually.
 * Body: { from?: string, to?: string, dateField?: 'createdAt' | 'updatedAt' }
 */
router.post('/run', adminAuth, async (req, res) => {
  try {
    // Rate limit check
    const now = Date.now();
    if (now - lastRunTime < RUN_COOLDOWN_MS) {
      const remainingSeconds = Math.ceil((RUN_COOLDOWN_MS - (now - lastRunTime)) / 1000);
      console.warn(`${LOG_PREFIX} Rate limit hit, ${remainingSeconds}s remaining`);
      return res.status(429).json({
        error: 'Too Many Requests',
        message: `Please wait ${remainingSeconds} seconds before running another report`,
        retryAfter: remainingSeconds,
      });
    }

    lastRunTime = now;

    const { from, to, dateField } = req.body || {};

    console.log(`${LOG_PREFIX} Running report: from=${from || 'none'}, to=${to || 'none'}, dateField=${dateField || 'updatedAt'}`);

    const result = await runReport({
      from,
      to,
      dateField: dateField || 'updatedAt',
      sendEmail: true,
    });

    console.log(`${LOG_PREFIX} Report completed: ${result.fileName}`);

    res.json({
      success: result.success,
      filePath: result.filePath,
      fileName: result.fileName,
      emailSent: result.emailSent,
    });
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
    await ensureReportsDir();
    const dir = reportOutDir();
    const absDir = resolve(dir);

    // List all xlsx files
    let files;
    try {
      files = readdirSync(absDir)
        .filter((f) => f.endsWith('.xlsx') && isValidReportFileName(f));
    } catch {
      files = [];
    }

    if (files.length === 0) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'No reports found',
      });
    }

    // Get stats and find most recent
    const fileStats = files.map((name) => {
      const fullPath = join(absDir, name);
      const stats = statSync(fullPath);
      return {
        name,
        size: stats.size,
        mtime: stats.mtime.toISOString(),
        mtimeMs: stats.mtimeMs,
      };
    });

    // Sort by mtime descending
    fileStats.sort((a, b) => b.mtimeMs - a.mtimeMs);
    const latest = fileStats[0];

    console.log(`${LOG_PREFIX} Latest report: ${latest.name}`);

    res.json({
      name: latest.name,
      size: latest.size,
      mtime: latest.mtime,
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
 * GET /admin/reports/download/:file
 * Download a specific report file.
 */
router.get('/download/:file', adminAuth, async (req, res) => {
  try {
    const { file } = req.params;

    // Validate filename strictly
    if (!isValidReportFileName(file)) {
      console.warn(`${LOG_PREFIX} Invalid filename requested: ${file}`);
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Invalid filename',
      });
    }

    // Must be xlsx
    if (!file.endsWith('.xlsx')) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Only .xlsx files can be downloaded',
      });
    }

    await ensureReportsDir();
    const dir = reportOutDir();
    const filePath = resolve(join(dir, file));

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

    // Set headers for file download
    res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Length', stats.size);

    // Stream the file
    const stream = createReadStream(filePath);
    stream.pipe(res);
  } catch (err) {
    console.error(`${LOG_PREFIX} Error downloading report:`, err);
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
    await ensureReportsDir();
    const dir = reportOutDir();
    const absDir = resolve(dir);

    let files;
    try {
      files = readdirSync(absDir)
        .filter((f) => f.endsWith('.xlsx') && isValidReportFileName(f));
    } catch {
      files = [];
    }

    const fileStats = files.map((name) => {
      const fullPath = join(absDir, name);
      const stats = statSync(fullPath);
      return {
        name,
        size: stats.size,
        mtime: stats.mtime.toISOString(),
      };
    });

    // Sort by mtime descending
    fileStats.sort((a, b) => new Date(b.mtime).getTime() - new Date(a.mtime).getTime());

    res.json({
      count: fileStats.length,
      files: fileStats,
    });
  } catch (err) {
    console.error(`${LOG_PREFIX} Error listing reports:`, err);
    res.status(500).json({
      error: 'Internal Server Error',
      message: err.message,
    });
  }
});

export default router;

