import config from '../config/env.js';


let warningLogged = false;

export function adminAuth(req, res, next) {
  const configuredToken = config.admin.apiToken;

  // If no token configured, allow request but log warning (once)
  if (!configuredToken) {
    if (!warningLogged) {
      console.warn('⚠️  [AdminAPI] ADMIN_API_TOKEN not set, admin routes are unprotected (dev-only)');
      warningLogged = true;
    }
    return next();
  }

  // Token is configured, require authentication
  const providedToken = req.headers['x-admin-token'];

  if (!providedToken) {
    console.warn(`⚠️  [AdminAPI] Unauthorized access attempt to ${req.path} - missing token`);
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Missing x-admin-token header'
    });
  }

  if (providedToken !== configuredToken) {
    console.warn(`⚠️  [AdminAPI] Unauthorized access attempt to ${req.path} - invalid token`);
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Invalid x-admin-token'
    });
  }

  // Valid token, proceed
  next();
}

export default adminAuth;

