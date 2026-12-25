import {
  findUrlsByUser,
  updateOwnedUrl,
  deactivateOwnedUrl,
} from '../repositories/url.repository.js';

import { deleteCachedUrl } from './url-cache.service.js';

import type { UrlRecord } from '../types/url.js';

export async function listUserUrls(userId: string): Promise<UrlRecord[]> {
  return findUrlsByUser(userId);
}

export async function updateUserUrl(
  shortCode: string,
  userId: string,
  update: {
    originalUrl?: string;
    expiresAt?: Date | null;
  }
): Promise<UrlRecord | null> {
  const updatedRecord = await updateOwnedUrl(shortCode, userId, update);

  if (updatedRecord) {
    await deleteCachedUrl(shortCode);
  }

  return updatedRecord;
}

export async function deactivateUserUrl(
  shortCode: string,
  userId: string
): Promise<UrlRecord | null> {
  const record = await deactivateOwnedUrl(shortCode, userId);

  if (record) {
    await deleteCachedUrl(shortCode);
  }

  return record;
}
