import nodemailer from 'nodemailer';
import { readFile } from 'fs/promises';
import { basename } from 'path';

const LOG_PREFIX = '[ReportMailer]';

interface SendReportEmailOptions {
    to: string;
    subject: string;
    attachmentPath: string;
    from?: string;
    to_?: string;
}

/**
 * Check if email delivery is configured.
 */
export function isEmailConfigured(): boolean {
    return !!(
        process.env.REPORT_EMAIL_TO &&
        process.env.SMTP_HOST &&
        process.env.SMTP_PORT &&
        process.env.SMTP_USER &&
        process.env.SMTP_PASS
    );
}

/**
 * Create nodemailer transporter from env.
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
 * Returns true on success, false on failure (logs warning, does not throw).
 */
export async function sendReportEmail(options: SendReportEmailOptions): Promise<boolean> {
    if (!isEmailConfigured()) {
        console.warn(`${LOG_PREFIX} Email not configured, skipping`);
        return false;
    }

    try {
        const transporter = createTransporter();
        const fileName = basename(options.attachmentPath);
        const fileContent = await readFile(options.attachmentPath);

        const mailOptions = {
            from: process.env.SMTP_USER,
            to: options.to,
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
        console.log(`${LOG_PREFIX} Email sent to ${options.to}`);
        return true;
    } catch (err) {
        console.warn(`${LOG_PREFIX} Failed to send email: ${(err as Error).message}`);
        return false;
    }
}

/**
 * Build report email subject from date range.
 */
export function buildReportSubject(from?: string, to?: string): string {
    const range = from || to ? `${from ?? 'start'} → ${to ?? 'end'}` : 'All time';
    return `WhatsApp Parts Bot – Operational Report (${range})`;
}

