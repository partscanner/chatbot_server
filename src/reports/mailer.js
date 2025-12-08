import nodemailer from 'nodemailer';
import { readFile } from 'fs/promises';
import { basename } from 'path';

const LOG_PREFIX = '[MAILER]';

/**
 * Check if email delivery is configured.
 * @returns {boolean}
 */
export function isEmailConfigured() {
  return !!(
    process.env.REPORT_EMAIL_TO &&
    process.env.SMTP_HOST &&
    process.env.SMTP_PORT &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASS
  );
}

/**
 * Check if dry-run mode is enabled.
 * @returns {boolean}
 */
export function isDryRunEnabled() {
  const val = process.env.MAILER_DRY;
  return val === 'true' || val === '1';
}

/**
 * Create nodemailer transporter from env.
 * @returns {import('nodemailer').Transporter}
 */
function createTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_PORT === '465',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

/**
 * Send report email with Excel attachment.
 * Returns result object with emailSent and dryRun flags.
 * @param {Object} options
 * @param {string} options.to - Recipient email
 * @param {string} options.subject - Email subject
 * @param {string} options.attachmentPath - Path to attachment
 * @returns {Promise<{emailSent: boolean, dryRun: boolean, recipient?: string, error?: string}>}
 */
export async function sendReportEmail(options) {
  const recipient = options.to || process.env.REPORT_EMAIL_TO || '';

  // Check if email is configured
  if (!isEmailConfigured()) {
    console.log(`${LOG_PREFIX} Email not configured, skipping`);
    return { emailSent: false, dryRun: false };
  }

  // Check for dry-run mode
  if (isDryRunEnabled()) {
    console.log(`${LOG_PREFIX} DRY RUN: would send to ${recipient}`);
    console.log(`${LOG_PREFIX} DRY RUN: subject: ${options.subject}`);
    console.log(`${LOG_PREFIX} DRY RUN: attachment: ${options.attachmentPath}`);
    return { emailSent: false, dryRun: true, recipient };
  }

  try {
    const transporter = createTransporter();
    const fileName = basename(options.attachmentPath);
    const fileContent = await readFile(options.attachmentPath);

    const mailOptions = {
      from: process.env.SMTP_USER,
      to: recipient,
      subject: options.subject,
      text: `Please find the attached WhatsApp Parts Bot Operational Report.\n\nGenerated automatically.`,
      attachments: [
        {
          filename: fileName,
          content: fileContent,
          contentType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
      ],
    };

    await transporter.sendMail(mailOptions);
    console.log(`${LOG_PREFIX} Email sent to ${recipient}`);
    return { emailSent: true, dryRun: false, recipient };
  } catch (err) {
    const errorMsg = err.message;
    console.warn(`${LOG_PREFIX} Failed to send email: ${errorMsg}`);
    return { emailSent: false, dryRun: false, recipient, error: errorMsg };
  }
}

/**
 * Build report email subject from date range.
 * @param {string} [from] - Start date
 * @param {string} [to] - End date
 * @returns {string}
 */
export function buildReportSubject(from, to) {
  const range = from || to ? `${from ?? 'start'} → ${to ?? 'end'}` : 'All time';
  return `WhatsApp Parts Bot – Operational Report (${range})`;
}
