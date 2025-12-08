/**
 * Rate limiting middleware for admin report endpoints.
 * Uses in-memory storage (can be switched to Redis later).
 */
import type { Request, Response, NextFunction } from 'express';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

// In-memory store for rate limiting
const rateLimitStore = new Map<string, RateLimitEntry>();

// Configuration
const WINDOW_MS = 60 * 60 * 1000; // 1 hour
const MAX_REQUESTS = 60; // 60 requests per hour

/**
 * Clean up expired entries periodically.
 */
function cleanupExpired(): void {
  const now = Date.now();
  for (const [key, entry] of rateLimitStore.entries()) {
    if (now >= entry.resetAt) {
      rateLimitStore.delete(key);
    }
  }
}

// Run cleanup every 5 minutes
setInterval(cleanupExpired, 5 * 60 * 1000);

/**
 * Get rate limit key from request.
 * Uses admin token if present, falls back to IP.
 */
function getRateLimitKey(req: Request): string {
  const token = req.headers['x-admin-token'];
  if (token && typeof token === 'string') {
    return `token:${token}`;
  }
  // Fallback to IP
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return `ip:${ip}`;
}

/**
 * Rate limiting middleware for report generation.
 * Limits to 60 requests/hour per admin token (or IP as fallback).
 */
export function reportsRateLimit(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const key = getRateLimitKey(req);
  const now = Date.now();

  let entry = rateLimitStore.get(key);

  // Create new entry if doesn't exist or expired
  if (!entry || now >= entry.resetAt) {
    entry = {
      count: 0,
      resetAt: now + WINDOW_MS,
    };
    rateLimitStore.set(key, entry);
  }

  // Increment count
  entry.count++;

  // Calculate remaining and reset time
  const remaining = Math.max(0, MAX_REQUESTS - entry.count);
  const resetSeconds = Math.ceil((entry.resetAt - now) / 1000);

  // Set rate limit headers
  res.setHeader('X-RateLimit-Limit', MAX_REQUESTS.toString());
  res.setHeader('X-RateLimit-Remaining', remaining.toString());
  res.setHeader('X-RateLimit-Reset', Math.ceil(entry.resetAt / 1000).toString());

  // Check if limit exceeded
  if (entry.count > MAX_REQUESTS) {
    console.warn(`[RateLimit] Exceeded for ${key}: ${entry.count}/${MAX_REQUESTS}`);

    res.status(429).json({
      error: 'Too Many Requests',
      message: `Rate limit exceeded. Try again in ${resetSeconds} seconds.`,
      retryAfter: resetSeconds,
    });
    return;
  }

  next();
}

/**
 * Create a custom rate limiter with configurable limits.
 */
export function createRateLimit(options: {
  windowMs?: number;
  maxRequests?: number;
}): (req: Request, res: Response, next: NextFunction) => void {
  const windowMs = options.windowMs ?? WINDOW_MS;
  const maxRequests = options.maxRequests ?? MAX_REQUESTS;
  const store = new Map<string, RateLimitEntry>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = getRateLimitKey(req);
    const now = Date.now();

    let entry = store.get(key);

    if (!entry || now >= entry.resetAt) {
      entry = {
        count: 0,
        resetAt: now + windowMs,
      };
      store.set(key, entry);
    }

    entry.count++;

    const remaining = Math.max(0, maxRequests - entry.count);
    const resetSeconds = Math.ceil((entry.resetAt - now) / 1000);

    res.setHeader('X-RateLimit-Limit', maxRequests.toString());
    res.setHeader('X-RateLimit-Remaining', remaining.toString());
    res.setHeader('X-RateLimit-Reset', Math.ceil(entry.resetAt / 1000).toString());

    if (entry.count > maxRequests) {
      res.status(429).json({
        error: 'Too Many Requests',
        message: `Rate limit exceeded. Try again in ${resetSeconds} seconds.`,
        retryAfter: resetSeconds,
      });
      return;
    }

    next();
  };
}

