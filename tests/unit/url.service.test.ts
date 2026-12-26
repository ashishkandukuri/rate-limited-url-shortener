import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../src/repositories/url.repository.js', () => ({
  createUrlRecord: vi.fn(),
  findUrlByCode: vi.fn(),
}));

vi.mock('../../src/services/url-cache.service.js', () => ({
  getCachedUrl: vi.fn(),
  cacheUrl: vi.fn(),
}));

import { createShortUrl, getShortUrl } from '../../src/services/url.service.js';
import {
  createUrlRecord,
  findUrlByCode,
} from '../../src/repositories/url.repository.js';
import {
  getCachedUrl,
  cacheUrl,
} from '../../src/services/url-cache.service.js';
import type { UrlRecord } from '../../src/types/url.js';

const sampleRecord: UrlRecord = {
  id: '10',
  shortCode: 'a',
  originalUrl: 'https://example.com',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  expiresAt: null,
  isActive: true,
  userId: '1',
};

describe('url service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  describe('createShortUrl', () => {
    it('should create URL in database and populate Redis cache', async () => {
      vi.mocked(createUrlRecord).mockResolvedValue(sampleRecord);
      vi.mocked(cacheUrl).mockResolvedValue(undefined);

      const result = await createShortUrl('https://example.com', '1');

      expect(createUrlRecord).toHaveBeenCalledWith('https://example.com', '1');
      expect(cacheUrl).toHaveBeenCalledWith(sampleRecord);
      expect(result).toEqual(sampleRecord);
    });

    it('should default userId to null for anonymous creation', async () => {
      vi.mocked(createUrlRecord).mockResolvedValue({
        ...sampleRecord,
        userId: null,
      });

      await createShortUrl('https://example.com');

      expect(createUrlRecord).toHaveBeenCalledWith('https://example.com', null);
    });
  });

  describe('getShortUrl', () => {
    it('should return cached record without querying PostgreSQL on cache hit', async () => {
      vi.mocked(getCachedUrl).mockResolvedValue(sampleRecord);

      const result = await getShortUrl('a');

      expect(result).toEqual(sampleRecord);
      expect(findUrlByCode).not.toHaveBeenCalled();
      expect(cacheUrl).not.toHaveBeenCalled();
    });

    it('should query database and populate cache on cache miss', async () => {
      vi.mocked(getCachedUrl).mockResolvedValue(null);
      vi.mocked(findUrlByCode).mockResolvedValue(sampleRecord);

      const result = await getShortUrl('a');

      expect(findUrlByCode).toHaveBeenCalledWith('a');
      expect(cacheUrl).toHaveBeenCalledWith(sampleRecord);
      expect(result).toEqual(sampleRecord);
    });

    it('should return null without caching when URL does not exist', async () => {
      vi.mocked(getCachedUrl).mockResolvedValue(null);
      vi.mocked(findUrlByCode).mockResolvedValue(null);

      const result = await getShortUrl('missing');

      expect(result).toBeNull();
      expect(cacheUrl).not.toHaveBeenCalled();
    });
  });
});
