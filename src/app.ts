import express from 'express';

import urlRouter from './routes/url.routes.js';

import { redirectController } from './controllers/url.controller.js';

import { notFoundHandler } from './middleware/not-found.middleware.js';

import { errorHandler } from './middleware/error.middleware.js';

import { redirectRateLimiter } from './config/rate-limiters.js';

const app = express();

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

// URL creation APIs
app.use('/api/urls', urlRouter);

// URL redirection
app.get('/:shortCode', redirectRateLimiter, redirectController);

// Unknown routes
app.use(notFoundHandler);

// Centralized error handling
app.use(errorHandler);

export default app;
