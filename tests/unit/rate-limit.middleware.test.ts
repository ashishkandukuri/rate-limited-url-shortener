import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response, NextFunction } from 'express';

const mockRedis = vi.hoisted(() => ({
  isReady: true,
  eval: vi.fn(),
}));

vi.mock('../../src/config/redis.js', () => ({
  redisClient: mockRedis,
}));

import { createRateLimiter } from '../../src/middleware/rate-limit.middleware.js';
import { SLIDING_WINDOW_SCRIPT } from '../../src/services/sliding-window.script.js';

function createMockResponse() {
  const headers = new Map<string, string>();
  const res = {
    setHeader: vi.fn((key: string, value: string) => {
      headers.set(key, value);
    }),
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    headers,
  };
  return res as unknown as Response & {
    setHeader: ReturnType<typeof vi.fn>;
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
    headers: Map<string, string>;
  };
}

describe('rate-limit middleware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRedis.isReady = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  describe('configuration validation', () => {
    it('should throw for invalid options', () => {
      expect(() =>
        createRateLimiter({ keyPrefix: '', windowMs: 1000, maxRequests: 5 })
      ).toThrow('Invalid rate-limiter configuration');

      expect(() =>
        createRateLimiter({ keyPrefix: 'test', windowMs: 0, maxRequests: 5 })
      ).toThrow('Invalid rate-limiter configuration');

      expect(() =>
        createRateLimiter({ keyPrefix: 'test', windowMs: 1000, maxRequests: -1 })
      ).toThrow('Invalid rate-limiter configuration');

      expect(() =>
        createRateLimiter({
          keyPrefix: 'test',
          windowMs: 1.5,
          maxRequests: 5,
        })
      ).toThrow('Invalid rate-limiter configuration');
    });
  });

  describe('request handling', () => {
    it('should allow request within limit and set rate-limit headers', async () => {
      const resetAtMs = 1_700_000_060_000;
      mockRedis.eval.mockResolvedValue([1, 2, resetAtMs, 0]);

      const limiter = createRateLimiter({
        keyPrefix: 'create',
        windowMs: 60_000,
        maxRequests: 5,
      });

      const req = { ip: '127.0.0.1' } as Request;
      const res = createMockResponse();
      const next = vi.fn() as unknown as NextFunction;

      await limiter(req, res, next);

      expect(mockRedis.eval).toHaveBeenCalledWith(SLIDING_WINDOW_SCRIPT, {
        keys: ['rate-limit:create:127.0.0.1'],
        arguments: ['60000', '5', expect.any(String)],
      });
      expect(res.headers.get('X-RateLimit-Limit')).toBe('5');
      expect(res.headers.get('X-RateLimit-Remaining')).toBe('3');
      expect(res.headers.get('X-RateLimit-Reset')).toBe(
        String(Math.ceil(resetAtMs / 1000))
      );
      expect(next).toHaveBeenCalledTimes(1);
    });

    it('should reject request exceeding limit with 429 and Retry-After', async () => {
      const resetAtMs = 1_700_000_060_000;
      mockRedis.eval.mockResolvedValue([0, 5, resetAtMs, 4200]);

      const limiter = createRateLimiter({
        keyPrefix: 'create',
        windowMs: 60_000,
        maxRequests: 5,
      });

      const req = { ip: '127.0.0.1' } as Request;
      const res = createMockResponse();
      const next = vi.fn() as unknown as NextFunction;

      await limiter(req, res, next);

      expect(res.headers.get('X-RateLimit-Remaining')).toBe('0');
      expect(res.headers.get('Retry-After')).toBe('5');
      expect(res.status).toHaveBeenCalledWith(429);
      expect(res.json).toHaveBeenCalledWith({
        error: 'Too Many Requests',
        message: 'You have exceeded the request limit.',
        limit: 5,
        windowMs: 60_000,
        retryAfterSeconds: 5,
      });
      expect(next).not.toHaveBeenCalled();
    });

    it('should normalize IPv4-mapped IPv6 addresses', async () => {
      mockRedis.eval.mockResolvedValue([1, 1, 1_700_000_060_000, 0]);

      const limiter = createRateLimiter({
        keyPrefix: 'redirect',
        windowMs: 60_000,
        maxRequests: 10,
      });

      await limiter(
        { ip: '::ffff:192.0.2.10' } as Request,
        createMockResponse(),
        vi.fn() as unknown as NextFunction
      );

      expect(mockRedis.eval).toHaveBeenCalledWith(
        SLIDING_WINDOW_SCRIPT,
        expect.objectContaining({
          keys: ['rate-limit:redirect:192.0.2.10'],
        })
      );
    });

    it('should group IPv6 addresses by /64 subnet', async () => {
      mockRedis.eval.mockResolvedValue([1, 1, 1_700_000_060_000, 0]);

      const limiter = createRateLimiter({
        keyPrefix: 'redirect',
        windowMs: 60_000,
        maxRequests: 10,
      });

      await limiter(
        { ip: '2001:db8:85a3:1234:abcd:ef01:2345:6789' } as Request,
        createMockResponse(),
        vi.fn() as unknown as NextFunction
      );

      expect(mockRedis.eval).toHaveBeenCalledWith(
        SLIDING_WINDOW_SCRIPT,
        expect.objectContaining({
          keys: ['rate-limit:redirect:2001:db8:85a3:1234::/64'],
        })
      );
    });

    it('should fail closed with 503 when Redis is not ready', async () => {
      mockRedis.isReady = false;

      const limiter = createRateLimiter({
        keyPrefix: 'create',
        windowMs: 60_000,
        maxRequests: 5,
      });

      const res = createMockResponse();
      const next = vi.fn() as unknown as NextFunction;

      await limiter({ ip: '127.0.0.1' } as Request, res, next);

      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.json).toHaveBeenCalledWith({
        error: 'Service temporarily unavailable',
        message: 'Rate limiter is unavailable. Please try again.',
      });
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 400 when client IP cannot be identified', async () => {
      const limiter = createRateLimiter({
        keyPrefix: 'create',
        windowMs: 60_000,
        maxRequests: 5,
      });

      const res = createMockResponse();
      const next = vi.fn() as unknown as NextFunction;

      await limiter({ ip: undefined } as Request, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: 'Unable to identify client IP',
      });
      expect(next).not.toHaveBeenCalled();
    });

    it('should fail closed with 503 when Redis eval throws', async () => {
      mockRedis.eval.mockRejectedValue(new Error('Redis EVAL failure'));

      const limiter = createRateLimiter({
        keyPrefix: 'create',
        windowMs: 60_000,
        maxRequests: 5,
      });

      const res = createMockResponse();
      const next = vi.fn() as unknown as NextFunction;

      await limiter({ ip: '127.0.0.1' } as Request, res, next);

      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.json).toHaveBeenCalledWith({
        error: 'Service temporarily unavailable',
        message: 'Unable to verify request limit.',
      });
      expect(next).not.toHaveBeenCalled();
    });

    it('should fail closed with 503 when Redis returns invalid result format', async () => {
      mockRedis.eval.mockResolvedValue(['bad', 'shape']);

      const limiter = createRateLimiter({
        keyPrefix: 'create',
        windowMs: 60_000,
        maxRequests: 5,
      });

      const res = createMockResponse();
      const next = vi.fn() as unknown as NextFunction;

      await limiter({ ip: '127.0.0.1' } as Request, res, next);

      expect(res.status).toHaveBeenCalledWith(503);
      expect(next).not.toHaveBeenCalled();
    });
  });
});
