import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { close, db } from "../test/helpers";

afterAll(async () => {
  await close();
});

// Scale rules (ADR-0016), checked against the migrated database so a new table can't skip them.
describe("index rules", () => {
  it("every workspace_id column has an index that starts with it", async () => {
    const missing = await db.execute<{ table: string }>(sql`
      select c.relname as "table"
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      where c.relnamespace = 'public'::regnamespace
        and c.relkind in ('r', 'p')
        and a.attname = 'workspace_id'
        and not a.attisdropped
        and not exists (select 1 from pg_index i where i.indrelid = c.oid and i.indkey[0] = a.attnum)
      order by 1
    `);
    expect(missing.map((r) => r.table)).toEqual([]);
  });

  it("every foreign key that cascades or sets null on delete has an index that starts with it", async () => {
    const missing = await db.execute<{ fk: string }>(sql`
      select c.conrelid::regclass::text || '.' || a.attname as fk
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f'
        and c.connamespace = 'public'::regnamespace
        and c.confdeltype in ('c', 'n')
        and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])
      order by 1
    `);
    expect(missing.map((r) => r.fk)).toEqual([]);
  });
});
