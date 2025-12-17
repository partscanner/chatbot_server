/**
 * Messaging Guard Service
 *
 * Provides SAFE_SEND functionality to protect against accidental
 * messages being sent to production users during development.
 *
 * Phase 3: Runtime Guards
 *
 * Behavior:
 * - If APP_ENV=development and SAFE_SEND=true (default), only recipients
 *   in WHATSAPP_RECIPIENT_ALLOWLIST or TEST_WHATSAPP_TO can receive messages.
 * - If APP_ENV=production, SAFE_SEND defaults to false.
 * - All blocked messages are logged with reason.
 *
 * Usage:
 *   import { canSendTo, guardedSend } from './services/messagingGuard.service.js';
 *
 *   const check = canSendTo('972501234567');
 *   if (!check.allowed) {
 *     console.log(`Blocked: ${check.reason}`);
 *     return;
 *   }
 */

import config, {
  checkRecipientAllowed,
  logMessagingSend,
  redactPhone,
} from '../config/runtimeEnv.js';

/**
 * Check if a recipient is allowed to receive messages
 * @param {string} recipient - Phone number (any format)
 * @returns {{ allowed: boolean, reason: string }}
 */
export function canSendTo(recipient) {
  return checkRecipientAllowed(recipient);
}

/**
 * Get SAFE_SEND configuration status
 * @returns {{ enabled: boolean, allowlistCount: number, environment: string }}
 */
export function getSafeSendStatus() {
  return {
    enabled: config.safeSend.enabled,
    allowlistCount: config.safeSend.allowlist.length,
    environment: config.appEnv,
  };
}

/**
 * Wrapper for sending messages with SAFE_SEND guard
 *
 * @param {object} params
 * @param {string} params.recipient - Phone number to send to
 * @param {string} params.messageKey - i18n message key (for logging)
 * @param {Function} params.sendFn - Actual send function to call if allowed
 * @returns {Promise<{ success: boolean, blocked?: boolean, reason?: string, result?: any }>}
 */
export async function guardedSend({ recipient, messageKey, sendFn }) {
  const check = canSendTo(recipient);

  if (!check.allowed) {
    // Log the blocked message
    logMessagingSend({
      action: 'blocked',
      recipient,
      messageKey,
      allowed: false,
      reason: check.reason,
      success: false,
    });

    console.warn(
      `[SAFE_SEND] Message blocked: ${messageKey} → ${redactPhone(recipient)} | Reason: ${check.reason}`
    );

    return {
      success: false,
      blocked: true,
      reason: check.reason,
    };
  }

  try {
    const result = await sendFn();

    logMessagingSend({
      action: 'send',
      recipient,
      messageKey,
      allowed: true,
      reason: check.reason,
      success: result.success !== false,
      error: result.error,
    });

    return {
      success: result.success !== false,
      blocked: false,
      result,
    };
  } catch (error) {
    logMessagingSend({
      action: 'send',
      recipient,
      messageKey,
      allowed: true,
      reason: check.reason,
      success: false,
      error: error.message,
    });

    return {
      success: false,
      blocked: false,
      error: error.message,
    };
  }
}

/**
 * Normalize a phone number to digits only
 * @param {string} phone
 * @returns {string}
 */
export function normalizePhone(phone) {
  return phone.replace(/\D/g, '');
}

/**
 * Check if SAFE_SEND would block a list of recipients
 * @param {string[]} recipients
 * @returns {{ blocked: string[], allowed: string[] }}
 */
export function checkRecipients(recipients) {
  const blocked = [];
  const allowed = [];

  for (const recipient of recipients) {
    const check = canSendTo(recipient);
    if (check.allowed) {
      allowed.push(recipient);
    } else {
      blocked.push(recipient);
    }
  }

  return { blocked, allowed };
}

export default {
  canSendTo,
  getSafeSendStatus,
  guardedSend,
  normalizePhone,
  checkRecipients,
};

