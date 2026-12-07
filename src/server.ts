import 'dotenv/config';

import app from './app.js';

import { checkDatabaseConnection, pool } from './config/database.js';

import { connectRedis, disconnectRedis } from './config/redis.js';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  try {
    // Connect to PostgreSQL.
    await checkDatabaseConnection();

    // Connect to Redis.
    await connectRedis();

    // Start Express only after both connections succeed.
    const server = app.listen(PORT, () => {
      console.log(`Server running at http://localhost:${PORT}`);
    });

    let isShuttingDown = false;

    async function shutdown(signal: string) {
      if (isShuttingDown) {
        return;
      }

      isShuttingDown = true;

      console.log(`${signal} received. Shutting down...`);

      server.close(async () => {
        try {
          await disconnectRedis();
          await pool.end();

          console.log('All connections closed');
        } catch (error) {
          console.error('Shutdown error:', error);
          process.exitCode = 1;
        }
      });
    }

    process.once('SIGINT', () => shutdown('SIGINT'));
    process.once('SIGTERM', () => shutdown('SIGTERM'));
  } catch (error) {
    console.error('Server startup failed:', error);

    try {
      await disconnectRedis();
    } catch (shutdownError) {
      console.error('Redis shutdown failed:', shutdownError);
    }

    await pool.end();

    process.exitCode = 1;
  }
}

startServer();
