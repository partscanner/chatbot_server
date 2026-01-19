import nodemailer from 'nodemailer';
import config from '../config/env.js';

let transporter = null;

function getTransporter() {
  if (!transporter) {
    const smtpConfig = {
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure
    };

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

    // Gmail: use SMTP_USER as from address to prevent sender mismatch errors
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
