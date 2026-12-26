import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

import app from '../../src/app.js';

describe('Health API Integration Tests', () => {
  it('should return HTTP 200', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
  });

  it('should return the correct response body', async () => {
    const response = await request(app).get('/health');

    expect(response.body).toEqual({
      status: 'OK',
      message: 'URL Shortener API is running',
    });
  });

  it('should return JSON content type', async () => {
    const response = await request(app).get('/health');

    expect(response.headers['content-type']).toContain('application/json');
  });

  it('should return 404 with path for an unknown route', async () => {
    const response = await request(app).get('/this-route-does-not-exist/test');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: 'Route not found',
      path: '/this-route-does-not-exist/test',
    });
  });

  it('should handle malformed JSON body via centralized error handler', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "broken');

    // Note: errorHandler currently returns 500 for all uncaught errors, including JSON SyntaxError.
    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: 'Internal server error',
    });
  });
});
