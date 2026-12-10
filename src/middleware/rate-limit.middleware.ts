import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { isIPv6 } from 'node:net';
import { redisClient } from '../config/redis.js';
import { SLIDING_WINDOW_SCRIPT } from '../services/sliding-window.script.js';

interface RateLimitOptions {
  keyPrefix: string;
  windowMs: number;
  maxRequests: number;
}


interface RateLimitResult {
  allowed: boolean;
  requestCount: number;
  resetAtMs: number;
  retryAfterMs: number;
}

function normalizeClientIp(rawIp: string): string {
  // Strip IPv4-mapped IPv6 prefix (e.g., "::ffff:127.0.0.1" -> "127.0.0.1")
  const ip = rawIp.startsWith('::ffff:') ? rawIp.slice(7) : rawIp;

  // Group IPv6 addresses by /64 subnet to prevent rotating interface IDs
  if (isIPv6(ip)) {
    const parts = ip.split(':');
    return `${parts.slice(0, 4).join(':')}::/64`;
  }

  return ip;
}

function parseRateLimitResult(result: unknown): RateLimitResult {
  if (!Array.isArray(result) || result.length !== 4) {
    throw new Error('Invalid Redis rate-limit response');
  }

  const [allowed, count, resetAt, retryAfter] = result;

  const values = [
    Number(allowed),
    Number(count),
    Number(resetAt),
    Number(retryAfter),
  ];

  if (!values.every(Number.isFinite) || ![0, 1].includes(values[0]!)) {
    throw new Error('Invalid values in Redis rate-limit response');
  }

  return {
    allowed: values[0] === 1,
    requestCount: values[1]!,
    resetAtMs: values[2]!,
    retryAfterMs: values[3]!,
  };
}

export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const { keyPrefix, windowMs, maxRequests } = options;

  if (
    !keyPrefix ||
    !Number.isSafeInteger(windowMs) ||
    windowMs <= 0 ||
    !Number.isSafeInteger(maxRequests) ||
    maxRequests <= 0
  ) {
    throw new Error('Invalid rate-limiter configuration');
  }

  return async function rateLimitMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
  ) {
    // The Redis-backed rate limiter must be available.
    if (!redisClient.isReady) {
      return res.status(503).json({
        error: 'Service temporarily unavailable',
        message: 'Rate limiter is unavailable. Please try again.',
      });
    }

    // Identify the client using its IP address.
    const rawIp = req.ip;

    if (!rawIp) {
      return res.status(400).json({
        error: 'Unable to identify client IP',
      });
    }

    const clientIp = normalizeClientIp(rawIp);

    // Each endpoint has its own Redis namespace.
    const redisKey = `rate-limit:${keyPrefix}:${clientIp}`;

    // Every request must have a unique sorted-set member.
    const requestId = randomUUID();

    try {
      const rawResult = await redisClient.eval(SLIDING_WINDOW_SCRIPT, {
        keys: [redisKey],
        arguments: [String(windowMs), String(maxRequests), requestId],
      });

      const result = parseRateLimitResult(rawResult);
      const remaining = Math.max(0, maxRequests - result.requestCount);
      const resetAtSeconds = Math.ceil(result.resetAtMs / 1000);

      // Inform the client about its current limit.
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(remaining));
      res.setHeader('X-RateLimit-Reset', String(resetAtSeconds));

      if (!result.allowed) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil(result.retryAfterMs / 1000)
        );

        res.setHeader('Retry-After', String(retryAfterSeconds));

        return res.status(429).json({
          error: 'Too Many Requests',
          message: 'You have exceeded the request limit.',
          limit: maxRequests,
          windowMs,
          retryAfterSeconds,
        });
      }

      // Request is allowed.
      return next();
    } catch (error) {
      console.error('Rate limiter failed:', error);

      // Fail closed: do not bypass an unavailable security control.
      return res.status(503).json({
        error: 'Service temporarily unavailable',
        message: 'Unable to verify request limit.',
      });
    }
  };
}
