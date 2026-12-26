import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../src/repositories/url.repository.js', () => ({
  findUrlsByUser: vi.fn(),
  updateOwnedUrl: vi.fn(),
  deactivateOwnedUrl: vi.fn(),
}));

vi.mock('../../src/services/url-cache.service.js', () => ({
  deleteCachedUrl: vi.fn(),
}));

import {
  listUserUrls,
  updateUserUrl,
  deactivateUserUrl,
} from '../../src/services/url-management.service.js';
import {
  findUrlsByUser,
  updateOwnedUrl,
  deactivateOwnedUrl,
} from '../../src/repositories/url.repository.js';
import { deleteCachedUrl } from '../../src/services/url-cache.service.js';
import type { UrlRecord } from '../../src/types/url.js';

const sampleRecord: UrlRecord = {
  id: '5',
  shortCode: '5',
  originalUrl: 'https://example.com/updated',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  expiresAt: null,
  isActive: true,
  userId: '1',
};

describe('url-management service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should list URLs for a user', async () => {
    vi.mocked(findUrlsByUser).mockResolvedValue([sampleRecord]);

    const result = await listUserUrls('1');

    expect(findUrlsByUser).toHaveBeenCalledWith('1');
    expect(result).toEqual([sampleRecord]);
  });

  it('should invalidate cache when update succeeds', async () => {
    vi.mocked(updateOwnedUrl).mockResolvedValue(sampleRecord);

    const result = await updateUserUrl('5', '1', {
      originalUrl: 'https://example.com/updated',
    });

    expect(updateOwnedUrl).toHaveBeenCalledWith('5', '1', {
      originalUrl: 'https://example.com/updated',
    });
    expect(deleteCachedUrl).toHaveBeenCalledWith('5');
    expect(result).toEqual(sampleRecord);
  });

  it('should not invalidate cache when update finds no owned URL', async () => {
    vi.mocked(updateOwnedUrl).mockResolvedValue(null);

    const result = await updateUserUrl('5', '999', {
      originalUrl: 'https://example.com/updated',
    });

    expect(deleteCachedUrl).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });

  it('should invalidate cache when deactivation succeeds', async () => {
    const deactivated = { ...sampleRecord, isActive: false };
    vi.mocked(deactivateOwnedUrl).mockResolvedValue(deactivated);

    const result = await deactivateUserUrl('5', '1');

    expect(deactivateOwnedUrl).toHaveBeenCalledWith('5', '1');
    expect(deleteCachedUrl).toHaveBeenCalledWith('5');
    expect(result).toEqual(deactivated);
  });

  it('should not invalidate cache when deactivation finds no owned active URL', async () => {
    vi.mocked(deactivateOwnedUrl).mockResolvedValue(null);

    const result = await deactivateUserUrl('5', '999');

    expect(deleteCachedUrl).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });
});
