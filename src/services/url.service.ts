import {
  createUrlRecord,
  findUrlByCode,
} from '../repositories/url.repository.js';

import { getCachedUrl, cacheUrl } from './url-cache.service.js';

import type { UrlRecord } from '../types/url.js';

export async function createShortUrl(
  originalUrl: string,
  userId: string | null = null
): Promise<UrlRecord> {
  // Create the URL in PostgreSQL, including its owner.
  const record = await createUrlRecord(originalUrl, userId);

  // Cache the newly created URL in Redis.
  await cacheUrl(record);

  return record;
}

export async function getShortUrl(
  shortCode: string
): Promise<UrlRecord | null> {
  // Step 1: Check Redis first.
  const cachedRecord = await getCachedUrl(shortCode);

  if (cachedRecord) {
    return cachedRecord;
  }

  // Step 2: If Redis misses, query PostgreSQL.
  console.log(`DATABASE LOOKUP: ${shortCode}`);

  const databaseRecord = await findUrlByCode(shortCode);

  if (!databaseRecord) {
    return null;
  }

  // Step 3: Populate Redis for future requests.
  await cacheUrl(databaseRecord);

  // Step 4: Return the database record.
  return databaseRecord;
}
