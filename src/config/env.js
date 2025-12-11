/**
 * Environment Configuration (JavaScript)
 *
 * Validates and exports environment variables.
 * Fails fast with clear error messages if required variables are missing.
 *
 * Usage:
 *   const { env } = require('./src/config/env.js');
 *   console.log(env.MONGODB_URI);
 */

import { cleanEnv, str, port, bool } from 'envalid';
import dotenv from 'dotenv';

// Load .env file
dotenv.config();

/**
 * Validated environment configuration
 */
export const env = cleanEnv(process.env, {
  // ─────────────────────────────────────────────────────────────────────────────
  // Required
  // ─────────────────────────────────────────────────────────────────────────────
  MONGODB_URI: str({
    desc: 'MongoDB connection string',
    example: 'mongodb://localhost:27017/chatbot',
  }),

  // ─────────────────────────────────────────────────────────────────────────────
  // Optional - Reports
  // ─────────────────────────────────────────────────────────────────────────────
  REPORTS_DIR: str({
    default: './reports',
    desc: 'Directory for report output files',
  }),

  // ─────────────────────────────────────────────────────────────────────────────
  // Optional - Email delivery
  // ─────────────────────────────────────────────────────────────────────────────
  REPORT_EMAIL_TO: str({
    default: '',
    desc: 'Email recipient for reports',
  }),

  SMTP_HOST: str({
    default: '',
    desc: 'SMTP server hostname',
  }),

  SMTP_PORT: port({
    default: 587,
    desc: 'SMTP server port (1-65535)',
  }),

  SMTP_USER: str({
    default: '',
    desc: 'SMTP username',
  }),

  SMTP_PASS: str({
    default: '',
    desc: 'SMTP password',
  }),

  // ─────────────────────────────────────────────────────────────────────────────
  // Optional - Mailer testing
  // ─────────────────────────────────────────────────────────────────────────────
  MAILER_DRY: bool({
    default: false,
    desc: 'When true, skip SMTP but log what would be sent',
  }),

  // ─────────────────────────────────────────────────────────────────────────────
  // Optional - Data enrichment
  // ─────────────────────────────────────────────────────────────────────────────
  PR_LOOKUP_CONV: bool({
    default: false,
    desc: 'When true, lookup Conversation for plate if not in PartRequest',
  }),

  // ─────────────────────────────────────────────────────────────────────────────
  // Optional - Translation / i18n
  // ─────────────────────────────────────────────────────────────────────────────
  TRANSLATE_PROVIDER: str({
    default: 'none',
    desc: 'Translation provider: none, google',
  }),

  GOOGLE_API_KEY: str({
    default: '',
    desc: 'Google Cloud API key for translation (optional)',
  }),

  TRANSLATE_CACHE: bool({
    default: true,
    desc: 'Cache translation results in dictionary files',
  }),

  // ─────────────────────────────────────────────────────────────────────────────
  // Optional - i18n Coverage Gates
  // ─────────────────────────────────────────────────────────────────────────────
  I18N_MIN_DICT_HIT_RATE: str({
    default: '0.50',
    desc: 'Minimum dictionary hit rate (0.0-1.0) for coverage gate',
  }),

  I18N_MAX_FALLBACK_RATE: str({
    default: '0.40',
    desc: 'Maximum fallback rate (0.0-1.0) for coverage gate',
  }),

  I18N_PROVIDER_MAX_CALLS: str({
    default: '200',
    desc: 'Maximum provider API calls per report generation',
  }),
});

/**
 * Check if email delivery is fully configured
 */
export function isEmailConfigured() {
  return Boolean(
    env.SMTP_HOST &&
    env.SMTP_USER &&
    env.SMTP_PASS &&
    env.REPORT_EMAIL_TO
  );
}

/**
 * Get reports directory path
 */
export function getReportsDir() {
  return env.REPORTS_DIR;
}
