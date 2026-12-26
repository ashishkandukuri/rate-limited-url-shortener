import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';

import app from '../../src/app.js';
import { pool } from '../../src/config/database.js';
import { redisClient } from '../../src/config/redis.js';
import { encodeBase62 } from '../../src/utils/base62.js';
import {
  setupIntegrationEnvironment,
  teardownIntegrationEnvironment,
  deleteRedisKeysByPattern,
  cleanupTestRecords,
} from '../helpers/test-env.js';
import {
  uniqueUrl,
  registerAndLoginTestUser,
} from '../helpers/test-data.js';

const createdShortCodes: string[] = [];
const createdEmails: string[] = [];

describe('URL Creation API Integration Tests', () => {
  beforeAll(async () => {
    await setupIntegrationEnvironment();
  });

  beforeEach(async () => {
    await deleteRedisKeysByPattern('rate-limit:create:*');
  });

  afterAll(async () => {
    await cleanupTestRecords({
      shortCodes: createdShortCodes,
      emails: createdEmails,
    });
    await deleteRedisKeysByPattern('rate-limit:create:*');
    await teardownIntegrationEnvironment();
  });

  it('should create a short URL anonymously, persist to PostgreSQL, and populate Redis cache', async () => {
    const originalUrl = uniqueUrl('anon');

    const response = await request(app)
      .post('/api/urls')
      .send({ url: originalUrl });

    expect(response.status).toBe(201);
    expect(response.body.message).toBe('Short URL created successfully');
    expect(response.body.originalUrl).toBe(originalUrl);
    expect(response.body.shortCode).toBe(
      encodeBase62(BigInt(response.body.id))
    );
    expect(response.body.shortUrl).toContain(`/${response.body.shortCode}`);
    expect(response.body.createdAt).toBeTruthy();

    createdShortCodes.push(response.body.shortCode);

    // Verify DB persistence
    const dbRow = await pool.query<{
      original_url: string;
      user_id: string | null;
      is_active: boolean;
    }>(
      'SELECT original_url, user_id::text, is_active FROM urls WHERE short_code = $1',
      [response.body.shortCode]
    );
    expect(dbRow.rows[0]).toEqual({
      original_url: originalUrl,
      user_id: null,
      is_active: true,
    });

    // Verify Redis cache populated
    const cached = await redisClient.get(`url:${response.body.shortCode}`);
    expect(cached).not.toBeNull();
    expect(JSON.parse(cached!).originalUrl).toBe(originalUrl);
  });

  it('should associate created URL with authenticated user', async () => {
    const user = await registerAndLoginTestUser();
    createdEmails.push(user.email);

    const originalUrl = uniqueUrl('auth');

    const response = await request(app)
      .post('/api/urls')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ url: originalUrl });

    expect(response.status).toBe(201);
    createdShortCodes.push(response.body.shortCode);

    const dbRow = await pool.query<{ user_id: string | null }>(
      'SELECT user_id::text FROM urls WHERE short_code = $1',
      [response.body.shortCode]
    );
    expect(dbRow.rows[0]?.user_id).toBe(user.user.id);
  });

  it('should reject URL creation with invalid Bearer token', async () => {
    const response = await request(app)
      .post('/api/urls')
      .set('Authorization', 'Bearer invalid-token')
      .send({ url: uniqueUrl('invalid-auth') });

    expect(response.status).toBe(401);
  });

  it('should accept HTTP and HTTPS URLs', async () => {
    const httpUrl = `http://example.com/http-${Date.now()}`;
    const httpsUrl = `https://example.com/https-${Date.now()}`;

    const httpRes = await request(app).post('/api/urls').send({ url: httpUrl });
    expect(httpRes.status).toBe(201);
    expect(httpRes.body.originalUrl).toBe(httpUrl);
    createdShortCodes.push(httpRes.body.shortCode);

    const httpsRes = await request(app)
      .post('/api/urls')
      .send({ url: httpsUrl });
    expect(httpsRes.status).toBe(201);
    expect(httpsRes.body.originalUrl).toBe(httpsUrl);
    createdShortCodes.push(httpsRes.body.shortCode);
  });

  it('should reject missing, empty, invalid, and unsupported-protocol URLs', async () => {
    const missing = await request(app).post('/api/urls').send({});
    expect(missing.status).toBe(400);
    expect(missing.body.error).toBe('URL is required');

    const empty = await request(app).post('/api/urls').send({ url: '   ' });
    expect(empty.status).toBe(400);
    expect(empty.body.error).toBe('URL is required');

    const invalid = await request(app)
      .post('/api/urls')
      .send({ url: 'not-a-valid-url' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error).toBe('Invalid URL');

    for (const badUrl of ['javascript:alert(1)', 'ftp://example.com/file']) {
      const res = await request(app).post('/api/urls').send({ url: badUrl });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Only HTTP and HTTPS URLs are allowed');
    }
  });

  it('should enforce the 5-requests-per-minute sliding-window rate limit', async () => {
    for (let i = 1; i <= 5; i++) {
      const res = await request(app)
        .post('/api/urls')
        .send({ url: uniqueUrl(`rl-${i}`) });

      expect(res.status).toBe(201);
      expect(res.headers['x-ratelimit-limit']).toBe('5');
      expect(res.headers['x-ratelimit-remaining']).toBe(String(5 - i));
      expect(res.headers['x-ratelimit-reset']).toBeTruthy();

      createdShortCodes.push(res.body.shortCode);
    }

    const blocked = await request(app)
      .post('/api/urls')
      .send({ url: uniqueUrl('rl-blocked') });

    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBeTruthy();
    expect(blocked.body).toMatchObject({
      error: 'Too Many Requests',
      limit: 5,
      windowMs: 60000,
    });
  });
});
