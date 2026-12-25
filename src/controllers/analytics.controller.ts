import type { Request, Response, NextFunction } from 'express';

import { getUserUrlAnalytics } from '../services/analytics.service.js';

export async function getUrlAnalyticsController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        error: 'Authentication required',
      });
    }

    const param = req.params.shortCode;
    const shortCode = typeof param === 'string' ? param.trim() : '';

    if (!shortCode) {
      return res.status(400).json({
        error: 'Short code is required',
      });
    }

    const analytics = await getUserUrlAnalytics(shortCode, userId);

    if (!analytics) {
      return res.status(404).json({
        error: 'URL not found',
      });
    }

    return res.status(200).json({
      analytics,
    });
  } catch (error) {
    next(error);
  }
}
