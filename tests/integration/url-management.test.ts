import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';

import app from '../../src/app.js';
import { redisClient } from '../../src/config/redis.js';
import {
  setupIntegrationEnvironment,
  teardownIntegrationEnvironment,
  deleteRedisKeysByPattern,
  cleanupTestRecords,
} from '../helpers/test-env.js';
import {
  uniqueUrl,
  registerAndLoginTestUser,
  type CreatedTestUser,
} from '../helpers/test-data.js';

const createdShortCodes: string[] = [];
const createdEmails: string[] = [];

async function createOwnedUrl(
  user: CreatedTestUser,
  originalUrl = uniqueUrl('mgmt')
): Promise<string> {
  await deleteRedisKeysByPattern('rate-limit:create:*');
  const response = await request(app)
    .post('/api/urls')
    .set('Authorization', `Bearer ${user.accessToken}`)
    .send({ url: originalUrl });
  expect(response.status).toBe(201);
  createdShortCodes.push(response.body.shortCode);
  return response.body.shortCode as string;
}

describe('URL Management API Integration Tests', () => {
  let userA: CreatedTestUser;
  let userB: CreatedTestUser;

  beforeAll(async () => {
    await setupIntegrationEnvironment();
    userA = await registerAndLoginTestUser();
    userB = await registerAndLoginTestUser();
    createdEmails.push(userA.email, userB.email);
  });

  beforeEach(async () => {
    await deleteRedisKeysByPattern('rate-limit:create:*');
    await deleteRedisKeysByPattern('rate-limit:redirect:*');
  });

  afterAll(async () => {
    await cleanupTestRecords({
      shortCodes: createdShortCodes,
      emails: createdEmails,
    });
    await deleteRedisKeysByPattern('rate-limit:create:*');
    await deleteRedisKeysByPattern('rate-limit:redirect:*');
    await teardownIntegrationEnvironment();
  });

  describe('GET /api/urls/me', () => {
    it('should list only the authenticated user URLs', async () => {
      const codeA = await createOwnedUrl(userA, uniqueUrl('user-a'));
      const codeB = await createOwnedUrl(userB, uniqueUrl('user-b'));

      const resA = await request(app)
        .get('/api/urls/me')
        .set('Authorization', `Bearer ${userA.accessToken}`);

      expect(resA.status).toBe(200);
      expect(resA.body.count).toBe(resA.body.urls.length);

      const codesA = (resA.body.urls as Array<{ shortCode: string }>).map(
        (u) => u.shortCode
      );
      expect(codesA).toContain(codeA);
      expect(codesA).not.toContain(codeB);
    });

    it('should return 401 when unauthenticated or JWT is invalid', async () => {
      expect((await request(app).get('/api/urls/me')).status).toBe(401);
      expect(
        (
          await request(app)
            .get('/api/urls/me')
            .set('Authorization', 'Bearer bad-token')
        ).status
      ).toBe(401);
    });
  });

  describe('PATCH /api/urls/:shortCode', () => {
    it('should update originalUrl and expiresAt and invalidate Redis cache', async () => {
      const shortCode = await createOwnedUrl(userA);
      const newUrl = uniqueUrl('updated');
      const futureExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);

      expect(await redisClient.get(`url:${shortCode}`)).not.toBeNull();

      const response = await request(app)
        .patch(`/api/urls/${shortCode}`)
        .set('Authorization', `Bearer ${userA.accessToken}`)
        .send({ url: newUrl, expiresAt: futureExpiry.toISOString() });

      expect(response.status).toBe(200);
      expect(response.body.message).toBe('URL updated successfully');
      expect(response.body.url.originalUrl).toBe(newUrl);
      expect(new Date(response.body.url.expiresAt).getTime()).toBe(
        futureExpiry.getTime()
      );

      // Cache must be invalidated
      expect(await redisClient.get(`url:${shortCode}`)).toBeNull();

      // Clear expiresAt with null
      const cleared = await request(app)
        .patch(`/api/urls/${shortCode}`)
        .set('Authorization', `Bearer ${userA.accessToken}`)
        .send({ expiresAt: null });

      expect(cleared.status).toBe(200);
      expect(cleared.body.url.expiresAt).toBeNull();
    });

    it('should reject invalid update payloads', async () => {
      const shortCode = await createOwnedUrl(userA);

      const empty = await request(app)
        .patch(`/api/urls/${shortCode}`)
        .set('Authorization', `Bearer ${userA.accessToken}`)
        .send({});
      expect(empty.status).toBe(400);
      expect(empty.body.error).toBe('Provide url or expiresAt to update');

      const badUrl = await request(app)
        .patch(`/api/urls/${shortCode}`)
        .set('Authorization', `Bearer ${userA.accessToken}`)
        .send({ url: 'ftp://invalid.example.com' });
      expect(badUrl.status).toBe(400);
      expect(badUrl.body.error).toBe('A valid HTTP or HTTPS URL is required');

      const badExpiry = await request(app)
        .patch(`/api/urls/${shortCode}`)
        .set('Authorization', `Bearer ${userA.accessToken}`)
        .send({ expiresAt: 'not-a-date' });
      expect(badExpiry.status).toBe(400);
      expect(badExpiry.body.error).toBe('Invalid expiresAt value');

      const pastExpiry = await request(app)
        .patch(`/api/urls/${shortCode}`)
        .set('Authorization', `Bearer ${userA.accessToken}`)
        .send({ expiresAt: new Date(Date.now() - 60_000).toISOString() });
      expect(pastExpiry.status).toBe(400);
      expect(pastExpiry.body.error).toBe('Expiry date must be in the future');
    });

    it('should prevent User B from updating User A URL and return 404 for nonexistent URL', async () => {
      const codeA = await createOwnedUrl(userA);

      const forbidden = await request(app)
        .patch(`/api/urls/${codeA}`)
        .set('Authorization', `Bearer ${userB.accessToken}`)
        .send({ url: uniqueUrl('hijack') });
      expect(forbidden.status).toBe(404);
      expect(forbidden.body.error).toBe('URL not found');

      const missing = await request(app)
        .patch('/api/urls/doesNotExist123')
        .set('Authorization', `Bearer ${userA.accessToken}`)
        .send({ url: uniqueUrl('missing') });
      expect(missing.status).toBe(404);
      expect(missing.body.error).toBe('URL not found');
    });

    it('should return 401 when unauthenticated', async () => {
      const response = await request(app)
        .patch('/api/urls/abc')
        .send({ url: uniqueUrl('unauth') });
      expect(response.status).toBe(401);
    });
  });

  describe('DELETE /api/urls/:shortCode', () => {
    it('should deactivate an owned URL, invalidate cache, and block redirects', async () => {
      const shortCode = await createOwnedUrl(userA);

      const response = await request(app)
        .delete(`/api/urls/${shortCode}`)
        .set('Authorization', `Bearer ${userA.accessToken}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        message: 'URL deactivated successfully',
        shortCode,
      });

      expect(await redisClient.get(`url:${shortCode}`)).toBeNull();

      // Redirect should now 404
      expect((await request(app).get(`/${shortCode}`)).status).toBe(404);

      // Deactivating again should return 404
      const secondDelete = await request(app)
        .delete(`/api/urls/${shortCode}`)
        .set('Authorization', `Bearer ${userA.accessToken}`);
      expect(secondDelete.status).toBe(404);
    });

    it('should prevent User B from deactivating User A URL', async () => {
      const codeA = await createOwnedUrl(userA);

      const response = await request(app)
        .delete(`/api/urls/${codeA}`)
        .set('Authorization', `Bearer ${userB.accessToken}`);

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('URL not found');
    });

    it('should return 401 when unauthenticated', async () => {
      const response = await request(app).delete('/api/urls/abc');
      expect(response.status).toBe(401);
    });
  });
});
