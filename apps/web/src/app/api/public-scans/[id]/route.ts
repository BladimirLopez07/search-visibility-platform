import { getPublicScan } from "@svp/db";
import { z } from "zod";
import { getDb } from "@/server/db";

export const dynamic = "force-dynamic";

/** Progress only (no results): polled by the result page while a scan runs. The random id is the capability. */
export async function GET(_request: Request, { params }: RouteContext<"/api/public-scans/[id]">): Promise<Response> {
  const { id } = await params;
  const scan = z.uuid().safeParse(id).success ? await getPublicScan(getDb(), id) : null;
  if (!scan) return Response.json({ error: "not_found" }, { status: 404, headers: { "cache-control": "no-store" } });
  return Response.json({ status: scan.status, pagesTotal: scan.pagesTotal, pagesDone: scan.pagesDone }, { headers: { "cache-control": "no-store" } });
}
