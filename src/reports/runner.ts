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

const LOG_PREFIX = '[ReportRunner]';

export interface RunReportOptions {
  from?: string;
  to?: string;
  dateField?: 'createdAt' | 'updatedAt';
  pairsLimit?: number;
  format?: 'xlsx' | 'json';
  csv?: boolean;
  csvDir?: string;
  sendEmail?: boolean;
}

export interface RunReportResult {
  success: boolean;
  filePath?: string;
  fileName?: string;
  emailSent?: boolean;
  data?: {
    distinctUsersWhoWrote: number;
    reachedHumanHandoff: number;
    usersWithMoreThanOneInbound: number;
    usersWon: number;
    vehiclePartPairs: unknown[];
  };
  csvPaths?: {
    kpis: string;
    pairs: string;
  };
}

/**
 * Run report generation programmatically.
 * Used by admin endpoints and potentially scheduled jobs.
 */
export async function runReport(options: RunReportOptions = {}): Promise<RunReportResult> {
  const {
    from,
    to,
    dateField = 'updatedAt',
    pairsLimit = 2000,
    format = 'xlsx',
    csv = false,
    csvDir = './reports/csv',
    sendEmail = true,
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

  const result: RunReportResult = {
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
      resolve(csvDir)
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
      },
      filePath
    );

    result.filePath = filePath;
    result.fileName = fileName;
    console.log(`${LOG_PREFIX} Excel written: ${filePath}`);

    // Send email if configured and requested (only for xlsx)
    if (sendEmail && isEmailConfigured()) {
      const recipient = process.env.REPORT_EMAIL_TO!;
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
