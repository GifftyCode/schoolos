import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { processOutbox } from "./outbox.js";
import { runDailyJobs } from "./scheduler.js";

const lagosHour = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: env.DEFAULT_TIMEZONE, hour: "2-digit", hour12: false }).format(new Date()));

/**
 * Starts the background loops: the outbox (emails and SMS, every few seconds) and the
 * daily jobs (checked every 30 minutes, run during school daytime hours so nobody is
 * texted at 3 a.m.; their dedupe keys make repeated runs harmless).
 * Returns a function that stops them.
 */
export function startWorkers() {
  let busy = false;
  const outbox = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const s = await processOutbox();
      if (s.sent || s.failed || s.retried) logger.info(s, "[outbox] processed");
    } catch (err) {
      logger.error({ err }, "[outbox] run failed");
    } finally {
      busy = false;
    }
  }, env.OUTBOX_INTERVAL_MS);

  const daily = setInterval(async () => {
    const h = lagosHour();
    if (h < 8 || h >= 18) return;
    try {
      logger.info(await runDailyJobs(), "[scheduler] daily jobs");
    } catch (err) {
      logger.error({ err }, "[scheduler] failed");
    }
  }, 30 * 60_000);

  outbox.unref();
  daily.unref();
  logger.info("[workers] outbox and scheduler started");
  return () => {
    clearInterval(outbox);
    clearInterval(daily);
  };
}
