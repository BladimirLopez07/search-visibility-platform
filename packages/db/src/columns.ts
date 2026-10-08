import { timestamp } from "drizzle-orm/pg-core";

/** Shared column helpers for feature schemas. */
export const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
