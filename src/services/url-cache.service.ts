import { redisClient } from '../config/redis.js';
import type { UrlRecord } from '../types/url.js';

// Cache a URL for a maximum of one hour.
const CACHE_TTL_SECONDS = 60 * 60;

// Keep all URL cache keys under one namespace.
function getCacheKey(shortCode: string): string {
  return `url:${shortCode}`;
}

// Convert a database record into JSON for Redis.
function serializeUrl(record: UrlRecord): string {
  return JSON.stringify(record);
}

// Convert Redis JSON back into a URL record.
function deserializeUrl(value: string): UrlRecord {
  const parsed = JSON.parse(value) as {
    id: string;
    shortCode: string;
    originalUrl: string;
    createdAt: string;
    expiresAt: string | null;
    isActive: boolean;
    userId: string | null;
  };

  const createdAt = new Date(parsed.createdAt);

  const expiresAt = parsed.expiresAt ? new Date(parsed.expiresAt) : null;

  if (
    typeof parsed.id !== 'string' ||
    typeof parsed.shortCode !== 'string' ||
    typeof parsed.originalUrl !== 'string' ||
    typeof parsed.isActive !== 'boolean' ||
    (parsed.userId !== null && typeof parsed.userId !== 'string') ||
    Number.isNaN(createdAt.getTime()) ||
    (expiresAt !== null && Number.isNaN(expiresAt.getTime()))
  ) {
    throw new Error('Invalid URL record found in Redis cache');
  }

  return {
    id: parsed.id,
    shortCode: parsed.shortCode,
    originalUrl: parsed.originalUrl,
    createdAt,
    expiresAt,
    isActive: parsed.isActive,
    userId: parsed.userId,
  };
}

// Read a URL record from Redis.
export async function getCachedUrl(
  shortCode: string
): Promise<UrlRecord | null> {
  if (!redisClient.isReady) {
    return null;
  }

  const key = getCacheKey(shortCode);

  try {
    const cachedValue = await redisClient.get(key);

    if (cachedValue === null) {
      console.log(`CACHE MISS: ${shortCode}`);
      return null;
    }

    try {
      const record = deserializeUrl(cachedValue);

      console.log(`CACHE HIT: ${shortCode}`);

      return record;
    } catch (error) {
      console.error('Invalid cached URL. Removing it:', error);

      await redisClient.del(key);

      return null;
    }
  } catch (error) {
    console.error('Redis GET failed:', error);

    // Cache failure should not stop URL redirection.
    return null;
  }
}

// Store a URL record in Redis.
export async function cacheUrl(record: UrlRecord): Promise<void> {
  if (!redisClient.isReady) {
    return;
  }

  const key = getCacheKey(record.shortCode);

  let ttl = CACHE_TTL_SECONDS;

  // Never let a cached record outlive its expiration date.
  if (record.expiresAt) {
    const remainingSeconds = Math.floor(
      (record.expiresAt.getTime() - Date.now()) / 1000
    );

    if (remainingSeconds <= 0) {
      return;
    }

    ttl = Math.min(ttl, remainingSeconds);
  }

  try {
    await redisClient.set(key, serializeUrl(record), {
      EX: ttl,
    });

    console.log(`CACHE SET: ${record.shortCode}, TTL: ${ttl}s`);
  } catch (error) {
    // Cache failures should not break the main application.
    console.error('Redis SET failed:', error);
  }
}

// Delete a URL record from Redis.
export async function deleteCachedUrl(shortCode: string): Promise<void> {
  if (!redisClient.isReady) {
    return;
  }

  try {
    await redisClient.del(getCacheKey(shortCode));

    console.log(`CACHE DELETE: ${shortCode}`);
  } catch (error) {
    console.error('Redis DELETE failed:', error);
  }
}
