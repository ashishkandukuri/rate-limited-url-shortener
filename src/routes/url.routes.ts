import { Router } from 'express';

import { createUrlController } from '../controllers/url.controller.js';

import { createUrlRateLimiter } from '../config/rate-limiters.js';

import { optionalAuthenticate } from '../middleware/auth.middleware.js';

const router = Router();

router.post(
  '/',
  optionalAuthenticate,
  createUrlRateLimiter,
  createUrlController
);

export default router;
