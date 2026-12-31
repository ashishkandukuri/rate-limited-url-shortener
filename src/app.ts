import express from 'express';

import urlRouter from './routes/url.routes.js';

import { redirectController } from './controllers/url.controller.js';

import { notFoundHandler } from './middleware/not-found.middleware.js';

import { errorHandler } from './middleware/error.middleware.js';

import { requestLogger } from './middleware/request-logger.middleware.js';

import { redirectRateLimiter } from './config/rate-limiters.js';

import authRouter from './routes/auth.routes.js';

import urlManagementRouter from './routes/url-management.routes.js';

import analyticsRouter from './routes/analytics.routes.js';

const app = express();

// Trust the first proxy hop (e.g., Render load balancer) so req.ip
// reflects the real client IP for rate limiting.
app.set('trust proxy', 1);

app.use(requestLogger);

app.use(
  express.json({
    limit: '10kb',
  })
);

// Health check
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'URL Shortener API is running',
  });
});

app.use('/api/auth', authRouter);

// URL creation APIs
app.use('/api/urls', urlRouter);

app.use('/api/urls', urlManagementRouter);

app.use('/api/urls', analyticsRouter);

// URL redirection
app.get('/:shortCode', redirectRateLimiter, redirectController);

// Unknown routes
app.use(notFoundHandler);

// Centralized error handling
app.use(errorHandler);

export default app;
