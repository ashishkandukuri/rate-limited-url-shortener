import { Router } from 'express';

import { authenticate } from '../middleware/auth.middleware.js';

import {
  listMyUrlsController,
  updateMyUrlController,
  deactivateMyUrlController,
} from '../controllers/url-management.controller.js';

const router = Router();

router.get('/me', authenticate, listMyUrlsController);

router.patch('/:shortCode', authenticate, updateMyUrlController);

router.delete('/:shortCode', authenticate, deactivateMyUrlController);

export default router;
