import { resolve, join } from 'path';
import { gatherAllMetrics } from './repository.js';
import { writeExcelReport } from './excelReport.js';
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
  sendEmail?: boolean;
}

export interface RunReportResult {
  success: boolean;
  filePath: string;
  fileName: string;
  emailSent?: boolean;
}

/**
 * Run report generation programmatically.
 * Used by admin endpoints and potentially scheduled jobs.
 */
export async function runReport(options: RunReportOptions = {}): Promise<RunReportResult> {
  const { from, to, dateField = 'updatedAt', sendEmail = true } = options;

  console.log(`${LOG_PREFIX} Starting report generation`);

  // Ensure output directory
  await ensureReportsDir();

  // Generate file path
  const fileName = reportFileName();
  const filePath = resolve(join(reportOutDir(), fileName));

  // Gather metrics
  const metrics = await gatherAllMetrics({ from, to, dateField });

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

  console.log(`${LOG_PREFIX} Report written: ${filePath}`);

  // Send email if configured and requested
  let emailSent = false;
  if (sendEmail && isEmailConfigured()) {
    const recipient = process.env.REPORT_EMAIL_TO!;
    const subject = buildReportSubject(from, to);
    emailSent = await sendReportEmail({
      to: recipient,
      subject,
      attachmentPath: filePath,
    });
  }

  return {
    success: true,
    filePath,
    fileName,
    emailSent,
  };
}

