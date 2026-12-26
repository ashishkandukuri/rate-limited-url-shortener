import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';

import app from '../../src/app.js';
import { pool } from '../../src/config/database.js';
import { redisClient } from '../../src/config/redis.js';
import {
  setupIntegrationEnvironment,
  teardownIntegrationEnvironment,
  deleteRedisKeysByPattern,
  cleanupTestRecords,
} from '../helpers/test-env.js';
import {
  uniqueUrl,
  setUrlActive,
  setUrlExpiration,
} from '../helpers/test-data.js';

const createdShortCodes: string[] = [];

async function createTestShortUrl(originalUrl = uniqueUrl('redir')) {
  await deleteRedisKeysByPattern('rate-limit:create:*');
  const response = await request(app)
    .post('/api/urls')
    .send({ url: originalUrl });
  expect(response.status).toBe(201);
  createdShortCodes.push(response.body.shortCode);
  return {
    id: response.body.id as string,
    shortCode: response.body.shortCode as string,
    originalUrl,
  };
}

describe('URL Redirection API Integration Tests', () => {
  beforeAll(async () => {
    await setupIntegrationEnvironment();
  });

  beforeEach(async () => {
    await deleteRedisKeysByPattern('rate-limit:create:*');
    await deleteRedisKeysByPattern('rate-limit:redirect:*');
  });

  afterAll(async () => {
    await cleanupTestRecords({ shortCodes: createdShortCodes });
    await deleteRedisKeysByPattern('rate-limit:create:*');
    await deleteRedisKeysByPattern('rate-limit:redirect:*');
    await teardownIntegrationEnvironment();
  });

  it('should redirect with 302 and Location header and record click analytics', async () => {
    const created = await createTestShortUrl();

    const response = await request(app)
      .get(`/${created.shortCode}`)
      .set('Referer', 'https://referrer.example.com/page')
      .set('User-Agent', 'Vitest-Supertest-Agent');

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe(created.originalUrl);
    expect(response.headers['x-ratelimit-limit']).toBe('120');

    const clicks = await pool.query<{
      referrer: string | null;
      user_agent: string | null;
    }>(
      'SELECT referrer, user_agent FROM url_clicks WHERE url_id = $1::bigint',
      [created.id]
    );
    expect(clicks.rows).toHaveLength(1);
    expect(clicks.rows[0]).toEqual({
      referrer: 'https://referrer.example.com/page',
      user_agent: 'Vitest-Supertest-Agent',
    });
  });

  it('should fall back to PostgreSQL on cache miss and repopulate Redis', async () => {
    const created = await createTestShortUrl();

    // Force a cache miss
    await redisClient.del(`url:${created.shortCode}`);
    expect(await redisClient.get(`url:${created.shortCode}`)).toBeNull();

    const response = await request(app).get(`/${created.shortCode}`);

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe(created.originalUrl);

    // Cache must be repopulated
    const repopulated = await redisClient.get(`url:${created.shortCode}`);
    expect(repopulated).not.toBeNull();
    expect(JSON.parse(repopulated!).originalUrl).toBe(created.originalUrl);
  });

  it('should serve redirect from Redis cache when cache entry is present', async () => {
    const created = await createTestShortUrl();
    const cachedKey = `url:${created.shortCode}`;

    // Confirm cached entry exists from creation
    const cachedBefore = await redisClient.get(cachedKey);
    expect(cachedBefore).not.toBeNull();

    const response = await request(app).get(`/${created.shortCode}`);

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe(created.originalUrl);
  });

  it('should return 404 for nonexistent short code', async () => {
    const response = await request(app).get('/nonexistentCode999');

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('Short URL not found');
  });

  it('should return 404 for inactive URL', async () => {
    const created = await createTestShortUrl();
    await setUrlActive(created.shortCode, false);
    await redisClient.del(`url:${created.shortCode}`);

    const response = await request(app).get(`/${created.shortCode}`);

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('Short URL not found');
  });

  it('should return 410 for expired URL', async () => {
    const created = await createTestShortUrl();
    await setUrlExpiration(
      created.shortCode,
      new Date(Date.now() - 60_000)
    );
    await redisClient.del(`url:${created.shortCode}`);

    const response = await request(app).get(`/${created.shortCode}`);

    expect(response.status).toBe(410);
    expect(response.body.error).toBe('Short URL has expired');
  });

  it('should return 400 for whitespace-only short code', async () => {
    const response = await request(app).get('/%20%20');

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Invalid short code');
  });

  it('should enforce redirect rate limit (120/min)', async () => {
    const created = await createTestShortUrl();

    // Pre-seed the sorted set with 120 members at current Redis time to avoid
    // making 120 slow HTTP round-trips while testing the exact Express middleware.
    const redisTime = (await redisClient.sendCommand([
      'TIME',
    ])) as [string, string];
    const nowMs =
      Number(redisTime[0]) * 1000 + Math.floor(Number(redisTime[1]) / 1000);
    const rateLimitKey = 'rate-limit:redirect:127.0.0.1';

    await redisClient.zAdd(
      rateLimitKey,
      Array.from({ length: 120 }, (_, i) => ({
        score: nowMs,
        value: `seed-${i}`,
      }))
    );
    await redisClient.pExpire(rateLimitKey, 60_000);

    const blocked = await request(app).get(`/${created.shortCode}`);

    expect(blocked.status).toBe(429);
    expect(blocked.headers['x-ratelimit-limit']).toBe('120');
    expect(blocked.headers['x-ratelimit-remaining']).toBe('0');
    expect(blocked.headers['retry-after']).toBeTruthy();
    expect(blocked.body.error).toBe('Too Many Requests');
  });
});
