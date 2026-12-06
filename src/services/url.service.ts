import {
  createUrlRecord,
  findUrlByCode,
} from '../repositories/url.repository.js';

import type { UrlRecord } from '../types/url.js';

export async function createShortUrl(originalUrl: string): Promise<UrlRecord> {
  return createUrlRecord(originalUrl);
}

export async function getShortUrl(
  shortCode: string
): Promise<UrlRecord | null> {
  return findUrlByCode(shortCode);
}
