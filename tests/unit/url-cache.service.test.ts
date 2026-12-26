import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockRedis = vi.hoisted(() => ({
  isReady: true,
  get: vi.fn(),
  set: vi.fn(),
  del: vi.fn(),
}));

vi.mock('../../src/config/redis.js', () => ({
  redisClient: mockRedis,
}));

import {
  getCachedUrl,
  cacheUrl,
  deleteCachedUrl,
} from '../../src/services/url-cache.service.js';
import type { UrlRecord } from '../../src/types/url.js';

function createSampleRecord(overrides: Partial<UrlRecord> = {}): UrlRecord {
  return {
    id: '1',
    shortCode: 'abc',
    originalUrl: 'https://example.com',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    expiresAt: null,
    isActive: true,
    userId: null,
    ...overrides,
  };
}

describe('url-cache service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRedis.isReady = true;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  describe('getCachedUrl', () => {
    it('should return null when Redis is not ready', async () => {
      mockRedis.isReady = false;

      const result = await getCachedUrl('abc');

      expect(result).toBeNull();
      expect(mockRedis.get).not.toHaveBeenCalled();
    });

    it('should return null on cache miss', async () => {
      mockRedis.get.mockResolvedValue(null);

      const result = await getCachedUrl('missing');

      expect(mockRedis.get).toHaveBeenCalledWith('url:missing');
      expect(result).toBeNull();
    });

    it('should deserialize and return a valid cached record on cache hit', async () => {
      const record = createSampleRecord({
        expiresAt: new Date('2027-01-01T00:00:00.000Z'),
        userId: '5',
      });
      mockRedis.get.mockResolvedValue(JSON.stringify(record));

      const result = await getCachedUrl('abc');

      expect(result).toEqual(record);
      expect(result?.createdAt).toBeInstanceOf(Date);
      expect(result?.expiresAt).toBeInstanceOf(Date);
    });

    it('should delete and return null when cached value is invalid JSON', async () => {
      mockRedis.get.mockResolvedValue('{bad-json');

      const result = await getCachedUrl('abc');

      expect(result).toBeNull();
      expect(mockRedis.del).toHaveBeenCalledWith('url:abc');
    });

    it('should delete and return null when cached object has invalid schema', async () => {
      mockRedis.get.mockResolvedValue(
        JSON.stringify({ id: 123, shortCode: 'abc' })
      );

      const result = await getCachedUrl('abc');

      expect(result).toBeNull();
      expect(mockRedis.del).toHaveBeenCalledWith('url:abc');
    });

    it('should return null when Redis GET throws', async () => {
      mockRedis.get.mockRejectedValue(new Error('Redis connection lost'));

      const result = await getCachedUrl('abc');

      expect(result).toBeNull();
    });
  });

  describe('cacheUrl', () => {
    it('should skip caching when Redis is not ready', async () => {
      mockRedis.isReady = false;

      await cacheUrl(createSampleRecord());

      expect(mockRedis.set).not.toHaveBeenCalled();
    });

    it('should cache a URL with default 3600s TTL', async () => {
      const record = createSampleRecord();

      await cacheUrl(record);

      expect(mockRedis.set).toHaveBeenCalledWith(
        'url:abc',
        JSON.stringify(record),
        { EX: 3600 }
      );
    });

    it('should clamp TTL to remaining time until expiresAt', async () => {
      const record = createSampleRecord({
        expiresAt: new Date(Date.now() + 120_000),
      });

      await cacheUrl(record);

      const options = mockRedis.set.mock.calls[0]?.[2] as { EX: number };
      expect(options.EX).toBeGreaterThan(110);
      expect(options.EX).toBeLessThanOrEqual(120);
    });

    it('should not cache an already-expired URL', async () => {
      const record = createSampleRecord({
        expiresAt: new Date(Date.now() - 5_000),
      });

      await cacheUrl(record);

      expect(mockRedis.set).not.toHaveBeenCalled();
    });

    it('should swallow Redis SET errors gracefully', async () => {
      mockRedis.set.mockRejectedValue(new Error('OOM command not allowed'));

      await expect(cacheUrl(createSampleRecord())).resolves.toBeUndefined();
    });
  });

  describe('deleteCachedUrl', () => {
    it('should skip deletion when Redis is not ready', async () => {
      mockRedis.isReady = false;

      await deleteCachedUrl('abc');

      expect(mockRedis.del).not.toHaveBeenCalled();
    });

    it('should delete the namespaced cache key', async () => {
      await deleteCachedUrl('abc');

      expect(mockRedis.del).toHaveBeenCalledWith('url:abc');
    });

    it('should swallow Redis DEL errors gracefully', async () => {
      mockRedis.del.mockRejectedValue(new Error('Redis error'));

      await expect(deleteCachedUrl('abc')).resolves.toBeUndefined();
    });
  });
});
