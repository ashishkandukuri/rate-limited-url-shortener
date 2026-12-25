import { Router } from 'express';

import { authenticate } from '../middleware/auth.middleware.js';

import { getUrlAnalyticsController } from '../controllers/analytics.controller.js';

const router = Router();

router.get('/:shortCode/analytics', authenticate, getUrlAnalyticsController);

export default router;
