import { logger } from "../config/logger.js";

// A tiny in-process event bus. Controllers announce what happened ("attendance.marked",
// "invoice.issued"…); subscribers (notifications today, others later) react. This keeps
// the modules decoupled and means a failing side effect (e.g. an email lookup) can never
// make the user's original action fail.
const handlers = new Map();

export function on(event, handler) {
  handlers.set(event, [...(handlers.get(event) ?? []), handler]);
}

/** Runs every subscriber, waits for them, and logs (never throws) any failure. */
export async function emit(event, payload) {
  const list = handlers.get(event) ?? [];
  await Promise.all(
    list.map(async (h) => {
      try {
        await h(payload);
      } catch (err) {
        logger.error({ err, event }, "[events] subscriber failed");
      }
    })
  );
}

/** For tests: forget every subscriber (so a test can register its own). */
export function clearAll() {
  handlers.clear();
}
