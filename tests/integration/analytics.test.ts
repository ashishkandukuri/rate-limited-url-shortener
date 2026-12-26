import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';

import app from '../../src/app.js';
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

async function createOwnedUrl(user: CreatedTestUser): Promise<string> {
  await deleteRedisKeysByPattern('rate-limit:create:*');
  const response = await request(app)
    .post('/api/urls')
    .set('Authorization', `Bearer ${user.accessToken}`)
    .send({ url: uniqueUrl('analytics') });
  expect(response.status).toBe(201);
  createdShortCodes.push(response.body.shortCode);
  return response.body.shortCode as string;
}

describe('Analytics API Integration Tests', () => {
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

  it('should return zero clicks and empty dailyClicks for a new URL', async () => {
    const shortCode = await createOwnedUrl(userA);

    const response = await request(app)
      .get(`/api/urls/${shortCode}/analytics`)
      .set('Authorization', `Bearer ${userA.accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.analytics.summary).toEqual({
      shortCode,
      totalClicks: '0',
      firstClick: null,
      lastClick: null,
    });
    expect(response.body.analytics.dailyClicks).toEqual([]);
  });

  it('should accurately track and aggregate multiple clicks', async () => {
    const shortCode = await createOwnedUrl(userA);

    await request(app).get(`/${shortCode}`);
    await request(app).get(`/${shortCode}`);
    await request(app).get(`/${shortCode}`);

    const response = await request(app)
      .get(`/api/urls/${shortCode}/analytics`)
      .set('Authorization', `Bearer ${userA.accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.analytics.summary.shortCode).toBe(shortCode);
    expect(response.body.analytics.summary.totalClicks).toBe('3');
    expect(response.body.analytics.summary.firstClick).toBeTruthy();
    expect(response.body.analytics.summary.lastClick).toBeTruthy();
    expect(response.body.analytics.dailyClicks).toHaveLength(1);
    expect(response.body.analytics.dailyClicks[0].clicks).toBe('3');
  });

  it('should return 404 for nonexistent URL or another user URL', async () => {
    const codeA = await createOwnedUrl(userA);

    const otherUser = await request(app)
      .get(`/api/urls/${codeA}/analytics`)
      .set('Authorization', `Bearer ${userB.accessToken}`);
    expect(otherUser.status).toBe(404);
    expect(otherUser.body.error).toBe('URL not found');

    const missing = await request(app)
      .get('/api/urls/missingCode999/analytics')
      .set('Authorization', `Bearer ${userA.accessToken}`);
    expect(missing.status).toBe(404);
    expect(missing.body.error).toBe('URL not found');
  });

  it('should return 401 when unauthenticated or JWT is invalid', async () => {
    expect(
      (await request(app).get('/api/urls/somecode/analytics')).status
    ).toBe(401);

    expect(
      (
        await request(app)
          .get('/api/urls/somecode/analytics')
          .set('Authorization', 'Bearer invalid-token')
      ).status
    ).toBe(401);
  });
});
