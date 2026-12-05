import { randomBytes } from 'node:crypto';

import {
  createUrlRecord,
  findUrlByCode,
} from '../repositories/url.repository.js';

import type { UrlRecord } from '../types/url.js';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}

export async function createShortUrl(originalUrl: string): Promise<UrlRecord> {
  const maxAttempts = 5;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const shortCode = randomBytes(4).toString('hex');

    try {
      return await createUrlRecord(shortCode, originalUrl);
    } catch (error) {
      if (isUniqueViolation(error) && attempt < maxAttempts) {
        continue;
      }

      throw error;
    }
  }

  throw new Error('Unable to generate a unique short code');
}

export async function getShortUrl(
  shortCode: string
): Promise<UrlRecord | null> {
  return findUrlByCode(shortCode);
}
