import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/sheet";
import { StatusTag } from "@/components/ui/status-tag";
import { capitalize } from "@/lib/format";
import { requireSession } from "@/server/session";
import { getCurrentWorkspace, listMyWorkspaces } from "@/server/workspace";
import { switchWorkspaceAction } from "./actions";

export default async function WorkspacesPage() {
  const session = await requireSession();
  const [mine, current] = await Promise.all([listMyWorkspaces(session), getCurrentWorkspace(session)]);
  return (
    <>
      <PageHeader title="Your workspaces">Switch between the workspaces you belong to.</PageHeader>
      <ul className="flex flex-col rounded-md border border-rule bg-surface">
        {mine.map((w) => (
          <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-4 last:border-0">
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{w.name}</span>
              <span className="text-sm text-muted">{capitalize(w.role)}</span>
            </div>
            {w.id === current?.id ? (
              <StatusTag tone="neutral" mark="check">Current</StatusTag>
            ) : (
              <form action={switchWorkspaceAction}>
                <input type="hidden" name="workspaceId" value={w.id} />
                <Button type="submit" intent="secondary" size="sm" aria-label={`Open ${w.name}`}>Open</Button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
