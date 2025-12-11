import { resolve, join } from 'path';
import { gatherAllMetrics } from './repository.js';
import { writeExcelReport } from './excelReport.js';
import { writeCsvExports } from './csvExport.js';
import {
  reportFileName,
  reportOutDir,
  ensureReportsDir,
} from './paths.js';
import { sendReportEmail, buildReportSubject, isEmailConfigured } from './mailer.js';
import { enrichPairsWithTesting } from './i18n/enrich.js';

const LOG_PREFIX = '[ReportRunner]';

/**
 * Run report generation programmatically.
 * Used by admin endpoints and potentially scheduled jobs.
 * @param {Object} options - Report options
 * @param {string} [options.from] - Start date (YYYY-MM-DD)
 * @param {string} [options.to] - End date (YYYY-MM-DD)
 * @param {'createdAt'|'updatedAt'} [options.dateField='updatedAt'] - Date field for won filtering
 * @param {number} [options.pairsLimit=2000] - Maximum vehicle-part pairs
 * @param {'xlsx'|'json'} [options.format='xlsx'] - Output format
 * @param {boolean} [options.csv=false] - Also export CSV
 * @param {string} [options.csvDir='./reports/csv'] - CSV output directory
 * @param {boolean} [options.sendEmail=true] - Send email if configured
 * @param {boolean} [options.testingCol=true] - Include Testing column
 * @param {boolean} [options.translateMissing=false] - Use provider for missing terms
 * @param {boolean} [options.strictI18n=false] - Fail if i18n coverage gates not met
 * @returns {Promise<Object>}
 */
export async function runReport(options = {}) {
  const {
    from,
    to,
    dateField = 'updatedAt',
    pairsLimit = 2000,
    format = 'xlsx',
    csv = false,
    csvDir = './reports/csv',
    sendEmail = true,
    testingCol = true,
    translateMissing = false,
    strictI18n = false,
  } = options;

  console.log(`${LOG_PREFIX} Starting report generation (format=${format})`);

  // Ensure output directory
  await ensureReportsDir();

  // Gather metrics
  const metrics = await gatherAllMetrics({ from, to, dateField });

  // Apply pairs limit
  if (metrics.vehiclePartPairs.length > pairsLimit) {
    metrics.vehiclePartPairs = metrics.vehiclePartPairs.slice(0, pairsLimit);
  }

  // Enrich pairs with Testing column if enabled
  let i18nCoveragePassed = true;
  if (testingCol) {
    console.log(`${LOG_PREFIX} Enriching pairs with Testing column...`);
    if (translateMissing) {
      console.log(`${LOG_PREFIX} Provider translation enabled`);
    }
    const enrichResult = await enrichPairsWithTesting(metrics.vehiclePartPairs, {
      translateMissing,
      strictI18n,
    });
    metrics.vehiclePartPairs = enrichResult.pairs;
    i18nCoveragePassed = enrichResult.coveragePassed;

    // Fail if strict mode and coverage gates not met
    if (strictI18n && !i18nCoveragePassed) {
      const error = new Error('i18n coverage gates not met (strict mode enabled)');
      error.code = 'I18N_COVERAGE_FAILED';
      throw error;
    }
  }

  const result = {
    success: true,
  };

  // CSV exports if requested
  if (csv) {
    const { kpisPath, pairsPath } = await writeCsvExports(
      {
        distinctUsersWhoWrote: metrics.distinctUsersWhoWrote,
        reachedHumanHandoff: metrics.reachedHumanHandoff,
        usersWithMoreThanOneInbound: metrics.usersWithMoreThanOneInbound,
        usersWon: metrics.usersWon,
        vehiclePartPairs: metrics.vehiclePartPairs,
      },
      resolve(csvDir),
      { includeTestingCol: testingCol }
    );
    result.csvPaths = { kpis: kpisPath, pairs: pairsPath };
    console.log(`${LOG_PREFIX} CSV written: ${kpisPath}, ${pairsPath}`);
  }

  // Format-specific output
  if (format === 'json') {
    // Return JSON data directly
    result.data = {
      distinctUsersWhoWrote: metrics.distinctUsersWhoWrote,
      reachedHumanHandoff: metrics.reachedHumanHandoff,
      usersWithMoreThanOneInbound: metrics.usersWithMoreThanOneInbound,
      usersWon: metrics.usersWon,
      vehiclePartPairs: metrics.vehiclePartPairs,
    };
    console.log(`${LOG_PREFIX} JSON data prepared`);
  } else {
    // Generate file path for Excel
    const fileName = reportFileName();
    const filePath = resolve(join(reportOutDir(), fileName));

    // Write Excel
    await writeExcelReport(
      {
        range: { from, to },
        metrics: {
          distinctUsersWhoWrote: metrics.distinctUsersWhoWrote,
          reachedHumanHandoff: metrics.reachedHumanHandoff,
          usersWithMoreThanOneInbound: metrics.usersWithMoreThanOneInbound,
          vehiclePartPairs: metrics.vehiclePartPairs,
          usersWon: metrics.usersWon,
        },
        meta: { generatedAt: new Date() },
        options: { includeTestingCol: testingCol },
      },
      filePath
    );

    result.filePath = filePath;
    result.fileName = fileName;
    console.log(`${LOG_PREFIX} Excel written: ${filePath}`);

    // Send email if configured and requested (only for xlsx)
    if (sendEmail && isEmailConfigured()) {
      const recipient = process.env.REPORT_EMAIL_TO;
      const subject = buildReportSubject(from, to);
      result.emailSent = await sendReportEmail({
        to: recipient,
        subject,
        attachmentPath: filePath,
      });
    } else {
      result.emailSent = false;
    }
  }

  return result;
}
