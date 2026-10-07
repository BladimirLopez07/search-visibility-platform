import * as Sentry from "@sentry/node";
import { SENTRY_DATA_COLLECTION } from "@svp/core";
import { PgBoss } from "pg-boss";
import { requireEnv } from "./env";
import { HEARTBEAT_QUEUE, heartbeat } from "./jobs/heartbeat";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  enabled: Boolean(process.env.SENTRY_DSN),
  environment: process.env.APP_STAGE ?? "local",
  dataCollection: { ...SENTRY_DATA_COLLECTION, httpBodies: [...SENTRY_DATA_COLLECTION.httpBodies] },
});

const boss = new PgBoss(requireEnv("DATABASE_URL"));
boss.on("error", (error) => {
  Sentry.captureException(error);
  console.error("pg-boss error", error);
});

await boss.start();
if (!(await boss.getQueue(HEARTBEAT_QUEUE))) await boss.createQueue(HEARTBEAT_QUEUE);
await boss.schedule(HEARTBEAT_QUEUE, "*/5 * * * *", {});
await boss.work(HEARTBEAT_QUEUE, async ([job]) => {
  try {
    console.log(JSON.stringify({ job: HEARTBEAT_QUEUE, id: job?.id, ...heartbeat() }));
  } catch (error) {
    Sentry.captureException(error);
    throw error;
  }
});
console.log("Worker started");

const shutdown = async () => {
  await boss.stop();
  await Sentry.close(2000);
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
