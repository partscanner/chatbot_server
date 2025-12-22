import config from '../config/env.js';

/**
 * Studio Webhook Authentication Middleware
 * 
 * Shared-secret authentication for Twilio Studio webhook endpoint.
 * Phase 1.2: Security & Hardening
 * 
 * If STUDIO_WEBHOOK_SECRET is set in environment:
 *   - Requires X-Studio-Secret header to match
 *   - Returns 403 if missing or wrong (JSON response for Studio)
 * 
 * If STUDIO_WEBHOOK_SECRET is NOT set:
 *   - Allows all requests (dev-only mode)
 *   - Logs warning on first request
 */

let warningLogged = false;

export function studioAuth(req, res, next) {
  const configuredSecret = config.studio.webhookSecret;
  const providedSecret = req.headers['x-studio-secret'];

  // Log authentication attempt details (sanitized)
  console.log(`[StudioAuth] Auth check - Secret configured: ${!!configuredSecret}, Header present: ${!!providedSecret}`);
  
  // Show last 4 chars of secrets for debugging (safe to log)
  if (configuredSecret) {
    console.log(`[StudioAuth] Expected secret ends with: ***${configuredSecret.slice(-4)}`);
  }
  if (providedSecret) {
    console.log(`[StudioAuth] Provided secret ends with: ***${providedSecret.slice(-4)}`);
  }

  // If no secret configured, allow request but log warning (once)
  if (!configuredSecret) {
    if (!warningLogged) {
      console.warn('⚠️  [StudioWebhook] WARNING: STUDIO_WEBHOOK_SECRET is not set. Endpoint is NOT authenticated (dev-only).');
      warningLogged = true;
    }
    return next();
  }

  // Secret is configured, require authentication
  if (!providedSecret) {
    console.warn(`⚠️  [StudioWebhook] Unauthorized access attempt - missing X-Studio-Secret header`);
    console.warn(`[StudioAuth] Request from IP: ${req.ip}, Path: ${req.path}, Method: ${req.method}`);
    console.warn(`[StudioAuth] DIAGNOSIS: Add X-Studio-Secret header to Twilio Studio HTTP Request widget`);
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Invalid studio secret',
      handoff: false
    });
  }

  if (providedSecret !== configuredSecret) {
    console.warn(`⚠️  [StudioWebhook] Unauthorized access attempt - invalid X-Studio-Secret`);
    console.warn(`[StudioAuth] Request from IP: ${req.ip}, Path: ${req.path}, Method: ${req.method}`);
    console.warn(`[StudioAuth] DIAGNOSIS: Secret mismatch - verify STUDIO_WEBHOOK_SECRET_DEV matches Twilio Flow variable`);
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Invalid studio secret',
      handoff: false
    });
  }

  // Valid secret, proceed
  console.log(`✅ [StudioWebhook] Authenticated request (secret valid)`);
  next();
}

export default studioAuth;

