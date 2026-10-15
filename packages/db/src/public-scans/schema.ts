import type { ScanResult } from "@svp/core";
import { index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";
import { createdAt } from "../columns";

export const publicScanStatus = pgEnum("public_scan_status", ["queued", "running", "done", "failed"]);

/** Anonymous light scans (spec 2A §7). Not tenant data. RLS on with no policies: server-only, read by id. Kept 30 days. */
export const publicScans = pgTable(
  "public_scans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    origin: text("origin").notNull(),
    ipHash: text("ip_hash"),
    userId: uuid("user_id").references(() => authUsers.id, { onDelete: "set null" }),
    status: publicScanStatus("status").notNull().default("queued"),
    pagesTotal: integer("pages_total").notNull().default(0),
    pagesDone: integer("pages_done").notNull().default(0),
    scoringVersion: text("scoring_version").notNull(),
    result: jsonb("result").$type<ScanResult>(),
    error: text("error"),
    createdAt: createdAt(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    index("public_scans_origin_created_idx").on(t.origin, t.createdAt.desc()),
    index("public_scans_created_idx").on(t.createdAt),
    index("public_scans_user_idx").on(t.userId),
    index("public_scans_status_created_idx").on(t.status, t.createdAt),
  ],
).enableRLS();
