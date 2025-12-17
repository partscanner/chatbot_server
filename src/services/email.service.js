import nodemailer from 'nodemailer';
import config from '../config/env.js';

/**
 * Email Service
 * 
 * Handles internal email notifications using nodemailer.
 * This is for internal use only (team notifications).
 */

let transporter = null;

/**
 * Gets or creates a nodemailer transporter instance.
 * Uses SMTP configuration from env.js.
 */
function getTransporter() {
  if (!transporter) {
    const smtpConfig = {
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure
    };

    // Add auth if credentials are provided
    if (config.smtp.user && config.smtp.pass) {
      smtpConfig.auth = {
        user: config.smtp.user,
        pass: config.smtp.pass
      };
    }

    transporter = nodemailer.createTransport(smtpConfig);
    
    console.log(`📧 [EmailService] SMTP configured: ${config.smtp.host}:${config.smtp.port}`);
  }

  return transporter;
}

/**
 * Sends an internal email.
 * 
 * @param {object} params
 * @param {string} params.to - Recipient email address
 * @param {string} params.subject - Email subject
 * @param {string} params.text - Plain text body
 * @param {string} [params.html] - HTML body (optional)
 * @returns {Promise<{success: boolean, error?: string, messageId?: string}>}
 */
export async function sendInternalEmail({ to, subject, text, html }) {
  try {
    console.log(`📧 [EmailService] Attempting to send email...`);
    console.log(`   To: ${to}`);
    console.log(`   From: ${config.notifications.emailFrom}`);
    console.log(`   Subject: ${subject}`);
    console.log(`   SMTP Host: ${config.smtp.host}:${config.smtp.port}`);
    console.log(`   SMTP Secure: ${config.smtp.secure}`);
    console.log(`   SMTP User: ${config.smtp.user ? '(configured)' : '(EMPTY)'}`);

    const transport = getTransporter();

    // Use SMTP_USER as from address if NOTIFY_EMAIL_FROM matches or for Gmail
    // This prevents sender mismatch errors
    const fromAddress = config.smtp.host?.includes('gmail') && config.smtp.user
      ? config.smtp.user
      : config.notifications.emailFrom;

    const mailOptions = {
      from: fromAddress,
      to,
      subject,
      text
    };

    if (html) {
      mailOptions.html = html;
    }

    console.log(`📤 [EmailService] Calling transport.sendMail()...`);
    const info = await transport.sendMail(mailOptions);

    console.log(`✅ [EmailService] Email send SUCCESS`);
    console.log(`   Message ID: ${info.messageId || 'N/A'}`);
    console.log(`   Response: ${info.response || 'N/A'}`);
    console.log(`   To: ${to}`);

    return {
      success: true,
      messageId: info.messageId
    };

  } catch (error) {
    console.error(`❌ [EmailService] Email send FAILED`);
    console.error(`   Error: ${error.message}`);
    console.error(`   Error Code: ${error.code || 'N/A'}`);
    console.error(`   To: ${to}`);
    console.error(`   From: ${config.notifications.emailFrom}`);
    console.error(`   SMTP Host: ${config.smtp.host}:${config.smtp.port}`);

    // Log more details in development
    if (config.nodeEnv === 'development') {
      console.error(`   Full Error Details:`, error);
    }

    return {
      success: false,
      error: error.message,
      errorCode: error.code
    };
  }
}

/**
 * Verifies SMTP connection (useful for startup checks).
 * 
 * @returns {Promise<boolean>}
 */
export async function verifyEmailConnection() {
  try {
    const transport = getTransporter();
    await transport.verify();
    console.log('✅ [EmailService] SMTP connection verified');
    return true;
  } catch (error) {
    console.warn('⚠️  [EmailService] SMTP verification failed:', error.message);
    return false;
  }
}

export default {
  sendInternalEmail,
  verifyEmailConnection
};

