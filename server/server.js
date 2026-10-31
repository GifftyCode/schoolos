import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import app from "./app.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { runMigrations } from "./config/migrations.js";
import { startWorkers } from "./services/workers.js";

async function start() {
  await connectDB();

  await runMigrations();

  const stopWorkers = env.WORKERS_ENABLED === "false" ? () => {} : startWorkers();

  const server = app.listen(env.PORT, () => {
    logger.info(`[server] listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  // Finish in-flight requests, then close the DB, so deploys never drop
  // a half-written payment or attendance save.
  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`[server] ${signal} received, shutting down`);
    stopWorkers();
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  }
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("unhandledRejection", (reason) => logger.error({ err: reason }, "unhandledRejection"));
  process.on("uncaughtException", (err) => {
    logger.fatal({ err }, "uncaughtException");
    shutdown("uncaughtException");
  });
}

start();
