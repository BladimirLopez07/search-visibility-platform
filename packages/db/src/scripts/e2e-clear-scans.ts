import { like } from "drizzle-orm";
import { createDb } from "../client";
import { publicScans } from "../public-scans/schema";
import { rateLimits } from "../rate-limit/schema";

/** Local/CI only: forget public scans of the local fixture site and their rate-limit counters, so e2e runs start clean. */
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
if (process.env.APP_STAGE && process.env.APP_STAGE !== "local") throw new Error("e2e-clear-scans is local/CI only");
const { db, close } = createDb(url);
await db.delete(publicScans).where(like(publicScans.origin, "http://localhost:%"));
await db.delete(rateLimits).where(like(rateLimits.key, "public-scan:%"));
await close();
