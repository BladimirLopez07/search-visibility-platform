export const HEARTBEAT_QUEUE = "heartbeat";

/** Proves the worker is consuming jobs. Real jobs arrive in later sub-projects. */
export function heartbeat(now: Date = new Date()): { ok: true; at: string } {
  return { ok: true, at: now.toISOString() };
}
