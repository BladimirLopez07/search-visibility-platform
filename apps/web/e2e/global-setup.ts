import { spawn, type ChildProcess } from "node:child_process";
import { resolve } from "node:path";

const ROOT = resolve(process.cwd(), "../..");
export const FIXTURE_PORT = 4555;

function start(args: string[], ready: RegExp, env: Record<string, string>): Promise<ChildProcess> {
  const child = spawn("pnpm", args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "inherit"], detached: true });
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for: pnpm ${args.join(" ")}`)), 60_000);
    child.stdout!.on("data", (chunk: Buffer) => {
      process.stdout.write(chunk);
      if (ready.test(chunk.toString())) {
        clearTimeout(timer);
        resolvePromise(child);
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`pnpm ${args.join(" ")} exited (${code})`));
    });
  });
}

/** Starts the fixture site and a real worker for the public scan journey; stops both afterwards. */
export default async function globalSetup() {
  const env = {
    DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:55322/postgres",
    APP_STAGE: "local",
    SCAN_ALLOW_LOOPBACK_PORTS: String(FIXTURE_PORT),
    APP_URL: "http://localhost:3100",
  };
  const site = await start(["--filter", "@svp/crawler", "fixture-site", String(FIXTURE_PORT)], /Fixture site on/, env);
  const worker = await start(["--filter", "@svp/worker", "start"], /Worker started/, env);
  return async () => {
    for (const child of [worker, site]) {
      child.removeAllListeners("exit");
      if (child.pid) process.kill(-child.pid, "SIGTERM");
    }
  };
}
