import { createClient } from 'redis';

const redisUrl = process.env.REDIS_URL;

if (!redisUrl) {
  throw new Error('REDIS_URL is not configured');
}

export const redisClient = createClient({
  url: redisUrl,

  socket: {
    connectTimeout: 5000,

    reconnectStrategy(retries) {
      if (retries > 5) {
        return new Error('Redis reconnection limit reached');
      }

      return Math.min(retries * 250, 2000);
    },
  },

  // Reject commands when disconnected instead of queueing them.
  disableOfflineQueue: true,
});

// Redis emits errors through this event.
redisClient.on('error', (error) => {
  console.error('Redis error:', error);
});

redisClient.on('ready', () => {
  console.log('Redis connection is ready');
});

redisClient.on('reconnecting', () => {
  console.log('Redis reconnecting...');
});

export async function connectRedis(): Promise<void> {
  if (!redisClient.isOpen) {
    await redisClient.connect();
  }

  const response = await redisClient.ping();

  if (response !== 'PONG') {
    throw new Error('Redis health check failed');
  }

  console.log('Redis connected:', response);
}

export async function disconnectRedis(): Promise<void> {
  if (redisClient.isOpen) {
    await redisClient.quit();
    console.log('Redis connection closed');
  }
}
