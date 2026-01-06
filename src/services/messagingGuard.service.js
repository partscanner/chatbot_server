import config, {
  checkRecipientAllowed,
  logMessagingSend,
  redactPhone,
} from '../config/runtimeEnv.js';

export function canSendTo(recipient) {
  return checkRecipientAllowed(recipient);
}

export function getSafeSendStatus() {
  return {
    enabled: config.safeSend.enabled,
    allowlistCount: config.safeSend.allowlist.length,
    environment: config.appEnv,
  };
}

export async function guardedSend({ recipient, messageKey, sendFn }) {
  const check = canSendTo(recipient);

  if (!check.allowed) {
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

export function normalizePhone(phone) {
  return phone.replace(/\D/g, '');
}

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
