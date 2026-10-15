import { PUBLIC_SCAN_QUEUE } from "@svp/core";
import { PgBoss } from "pg-boss";
import { serverEnv } from "./env";

type Holder = { svpQueue?: Promise<PgBoss> };
const holder = globalThis as unknown as Holder;

/** Send-only pg-boss client: the worker owns schema, queues, schedules, and maintenance. */
function queue(): Promise<PgBoss> {
  holder.svpQueue ??= (async () => {
    const boss = new PgBoss({ connectionString: serverEnv().DATABASE_URL, max: 2, supervise: false, schedule: false, migrate: false });
    boss.on("error", (error) => console.error("pg-boss error", error));
    await boss.start();
    return boss;
  })();
  return holder.svpQueue;
}

export async function enqueuePublicScan(scanId: string): Promise<void> {
  await (await queue()).send(PUBLIC_SCAN_QUEUE, { scanId }, { retryLimit: 1, retryDelay: 5, expireInSeconds: 120 });
}
