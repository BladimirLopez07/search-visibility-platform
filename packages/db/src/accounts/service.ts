import { eq } from "drizzle-orm";
import type { DbOrTx } from "../client";
import { platformAdmins } from "./schema";

export async function isPlatformAdmin(db: DbOrTx, userId: string): Promise<boolean> {
  const [row] = await db.select().from(platformAdmins).where(eq(platformAdmins.userId, userId)).limit(1);
  return Boolean(row);
}
