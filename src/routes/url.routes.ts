import { Router } from 'express';

import { createUrlController } from '../controllers/url.controller.js';

import { createUrlRateLimiter } from '../config/rate-limiters.js';

const router = Router();

router.post('/', createUrlRateLimiter, createUrlController);

export default router;
