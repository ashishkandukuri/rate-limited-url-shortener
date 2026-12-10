import { createRateLimiter } from '../middleware/rate-limit.middleware.js';

// URL creation is expensive and should have a stricter limit.
export const createUrlRateLimiter = createRateLimiter({
  keyPrefix: 'create',
  windowMs: 60 * 1000,
  maxRequests: 5,
});

// Redirects are more frequent, so allow more requests.
export const redirectRateLimiter = createRateLimiter({
  keyPrefix: 'redirect',
  windowMs: 60 * 1000,
  maxRequests: 120,
});
