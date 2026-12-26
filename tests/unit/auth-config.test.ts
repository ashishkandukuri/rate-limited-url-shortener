import { describe, it, expect, afterEach, vi } from 'vitest';

const ORIGINAL_SECRET = process.env.JWT_SECRET;

describe('authConfig', () => {
  afterEach(() => {
    vi.resetModules();
    if (ORIGINAL_SECRET === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = ORIGINAL_SECRET;
    }
  });

  it('should load valid auth configuration when JWT_SECRET is >= 32 bytes', async () => {
    process.env.JWT_SECRET = 'a'.repeat(32);

    const { authConfig } = await import('../../src/config/auth.js');

    expect(authConfig.jwtSecret).toBe('a'.repeat(32));
    expect(authConfig.jwtExpiresIn).toBe('15m');
    expect(authConfig.issuer).toBe('rate-limited-url-shortener');
    expect(authConfig.audience).toBe('rate-limited-url-shortener-api');
  });

  it('should throw when JWT_SECRET is shorter than 32 bytes', async () => {
    process.env.JWT_SECRET = 'too-short-secret';

    await expect(import('../../src/config/auth.js')).rejects.toThrow(
      'JWT_SECRET must be configured with at least 32 bytes'
    );
  });
});
