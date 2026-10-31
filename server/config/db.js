import mongoose from "mongoose";
import { env } from "./env.js";
import { logger } from "./logger.js";

export async function connectDB() {
  mongoose.set("strictQuery", true);

  try {
    await mongoose.connect(env.MONGO_URI, {
      serverSelectionTimeoutMS: 10_000,
      maxPoolSize: 20,
    });
    logger.info(`[db] connected -> ${mongoose.connection.host}/${mongoose.connection.name}`);
  } catch (err) {
    logger.fatal({ err: err.message }, "[db] connection failed");
    process.exit(1);
  }

  mongoose.connection.on("disconnected", () => logger.warn("[db] disconnected"));
  mongoose.connection.on("reconnected", () => logger.info("[db] reconnected"));
}

export async function disconnectDB() {
  await mongoose.connection.close();
}
