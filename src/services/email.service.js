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
    console.log(`📧 [EmailService] Sending email to ${to}: ${subject}`);

    const transport = getTransporter();

    const mailOptions = {
      from: config.notifications.emailFrom,
      to,
      subject,
      text
    };

    if (html) {
      mailOptions.html = html;
    }

    const info = await transport.sendMail(mailOptions);

    console.log(`✅ [EmailService] Email sent successfully: ${info.messageId}`);

    return {
      success: true,
      messageId: info.messageId
    };

  } catch (error) {
    console.error(`❌ [EmailService] Failed to send email to ${to}:`, error.message);

    // Log more details in development
    if (config.nodeEnv === 'development') {
      console.error('   Details:', error);
    }

    return {
      success: false,
      error: error.message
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

