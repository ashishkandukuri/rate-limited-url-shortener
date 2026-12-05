import 'dotenv/config';

import app from './app.js';

import { checkDatabaseConnection, pool } from './config/database.js';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  try {
    await checkDatabaseConnection();

    const server = app.listen(PORT, () => {
      console.log(`Server running at http://localhost:${PORT}`);
    });

    async function shutdown(signal: string) {
      console.log(`${signal} received. Shutting down...`);

      server.close(async () => {
        try {
          await pool.end();
          console.log('Database connections closed');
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

    await pool.end();

    process.exitCode = 1;
  }
}

startServer();
