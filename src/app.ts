import express, { type Request, type Response } from 'express';
import { randomBytes } from 'node:crypto';

const app = express();

app.use(express.json());

// Temporary in-memory storage.
// We will replace this with PostgreSQL later.
const urlStore = new Map<string, string>();

// Health check API
app.get('/health', (req: Request, res: Response) => {
  res.status(200).json({
    status: 'OK',
    message: 'URL Shortener API is running',
    timestamp: new Date().toISOString(),
  });
});

// Create a short URL
app.post('/api/urls', (req: Request, res: Response) => {
  const { url } = req.body as { url?: unknown };

  // Validate request body
  if (typeof url !== 'string' || url.trim() === '') {
    return res.status(400).json({
      error: 'URL is required',
    });
  }

  // Validate URL format and protocol
  let parsedUrl: URL;

  try {
    parsedUrl = new URL(url);
  } catch {
    return res.status(400).json({
      error: 'Invalid URL',
    });
  }

  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    return res.status(400).json({
      error: 'Only HTTP and HTTPS URLs are allowed',
    });
  }

  // Generate a temporary random short code
  let shortCode: string;

  do {
    shortCode = randomBytes(4).toString('hex');
  } while (urlStore.has(shortCode));

  // Save URL mapping in memory
  urlStore.set(shortCode, url);

  return res.status(201).json({
    message: 'Short URL created successfully',
    originalUrl: url,
    shortCode,
    shortUrl: `http://localhost:3000/${shortCode}`,
  });
});

// Redirect using short code
app.get('/:shortCode', (req: Request, res: Response) => {
  const { shortCode } = req.params;

  if (typeof shortCode !== 'string') {
    return res.status(400).json({
      error: 'Invalid short code',
    });
  }

  const originalUrl = urlStore.get(shortCode);

  if (!originalUrl) {
    return res.status(404).json({
      error: 'Short URL not found',
    });
  }

  return res.redirect(302, originalUrl);
});

// Handle unknown routes
app.use((req: Request, res: Response) => {
  res.status(404).json({
    error: 'Route not found',
  });
});

export default app;
