import * as Sentry from "@sentry/node";
import {
  loopbackPortsFromEnv,
  PUBLIC_SCAN_BUDGET_MS,
  PUBLIC_SCAN_MAINTENANCE_QUEUE,
  PUBLIC_SCAN_PAGE_CAP,
  PUBLIC_SCAN_QUEUE,
  SENTRY_DATA_COLLECTION,
} from "@svp/core";
import { crawlSite } from "@svp/crawler";
import { createDb } from "@svp/db";
import { PgBoss } from "pg-boss";
import { requireEnv } from "./env";
import { HEARTBEAT_QUEUE, heartbeat } from "./jobs/heartbeat";
import { runPublicScan, type PublicScanJob } from "./jobs/public-scan";
import { runPublicScanMaintenance } from "./jobs/public-scan-maintenance";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  enabled: Boolean(process.env.SENTRY_DSN),
  environment: process.env.APP_STAGE ?? "local",
  dataCollection: { ...SENTRY_DATA_COLLECTION, httpBodies: [...SENTRY_DATA_COLLECTION.httpBodies] },
});

const databaseUrl = requireEnv("DATABASE_URL");
const appUrl = process.env.APP_URL ?? "http://localhost:3000";
// Local development and CI only: lets the crawler reach the e2e fixture site on localhost.
const allowLoopbackPorts = loopbackPortsFromEnv(process.env.APP_STAGE, process.env.SCAN_ALLOW_LOOPBACK_PORTS);
const { db, close: closeDb } = createDb(databaseUrl);

const boss = new PgBoss(databaseUrl);
boss.on("error", (error) => {
  Sentry.captureException(error);
  console.error("pg-boss error", error);
});

/** Logs to Sentry and rethrows, so pg-boss records the failure and retries. */
const reported = <T>(name: string, fn: () => Promise<T>) =>
  fn().catch((error: unknown) => {
    Sentry.captureException(error, { tags: { job: name } });
    throw error;
  });

await boss.start();
for (const queue of [HEARTBEAT_QUEUE, PUBLIC_SCAN_QUEUE, PUBLIC_SCAN_MAINTENANCE_QUEUE]) {
  if (!(await boss.getQueue(queue))) await boss.createQueue(queue);
}
await boss.schedule(HEARTBEAT_QUEUE, "*/5 * * * *", {});
await boss.schedule(PUBLIC_SCAN_MAINTENANCE_QUEUE, "*/5 * * * *", {});

await boss.work(HEARTBEAT_QUEUE, async ([job]) => {
  await reported(HEARTBEAT_QUEUE, async () => console.log(JSON.stringify({ job: HEARTBEAT_QUEUE, id: job?.id, ...heartbeat() })));
});

await boss.work<PublicScanJob>(PUBLIC_SCAN_QUEUE, { localConcurrency: 4, pollingIntervalSeconds: 1 }, async ([job]) => {
  if (!job) return;
  await reported(PUBLIC_SCAN_QUEUE, () =>
    runPublicScan(job.data.scanId, {
      db,
      crawl: (origin, onProgress) =>
        crawlSite(origin, { pageCap: PUBLIC_SCAN_PAGE_CAP, budgetMs: PUBLIC_SCAN_BUDGET_MS, botInfoUrl: `${appUrl}/bot`, allowLoopbackPorts, onProgress }),
    }),
  );
});

await boss.work(PUBLIC_SCAN_MAINTENANCE_QUEUE, async () => {
  await reported(PUBLIC_SCAN_MAINTENANCE_QUEUE, async () => {
    console.log(JSON.stringify({ job: PUBLIC_SCAN_MAINTENANCE_QUEUE, ...(await runPublicScanMaintenance(db)) }));
  });
});
console.log("Worker started");

const shutdown = async () => {
  await boss.stop();
  await closeDb();
  await Sentry.close(2000);
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
