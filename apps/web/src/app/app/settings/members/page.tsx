import { can, checkMemberChange, INVITE_ROLES, seatPlanOf } from "@svp/core";
import { countSeatsUsed, getWorkspacePlan, listMembers, listPendingInvitations } from "@svp/db";
import { notFound } from "next/navigation";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { PageHeader, Sheet } from "@/components/ui/sheet";
import { capitalize, formatDate } from "@/lib/format";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { requireWorkspace } from "@/server/workspace";
import { removeMemberAction, revokeInvitationAction } from "./actions";
import { InviteForm } from "./invite-form";
import { MemberRoleForm } from "./member-role-form";

const th = "px-4 py-3 text-left text-xs font-medium text-muted";

export default async function MembersPage() {
  const session = await requireSession();
  const workspace = await requireWorkspace(session);
  if (!can(workspace.role, "members.manage")) notFound();

  const db = getDb();
  const plan = await getWorkspacePlan(db, workspace.id);
  const seatPlan = seatPlanOf(plan);
  const [members, invites, seatsUsed] = await Promise.all([
    listMembers(db, workspace.id),
    listPendingInvitations(db, workspace.id),
    countSeatsUsed(db, workspace.id, seatPlan),
  ]);
  const roles = INVITE_ROLES.filter((r) => r === "viewer" || seatPlan.rolesAndApprovals);

  return (
    <>
      <PageHeader title="Members">
        {plan.name} plan · <span className="tabular-nums">{seatsUsed} of {seatPlan.seats}</span> seats used
        {seatPlan.viewerSeats ? " · Viewers are free" : ""}
      </PageHeader>

      <Sheet title="Invite someone" titleId="invite-heading"><InviteForm roles={roles} /></Sheet>

      <section aria-labelledby="members-heading" className="flex flex-col gap-3">
        <h2 id="members-heading" className="text-[15px] font-semibold">People</h2>
        <div className="relative overflow-x-auto rounded-md border border-rule bg-surface">
          <table className="w-full min-w-[640px] text-sm">
            <caption className="sr-only">Workspace members</caption>
            <thead className="border-b border-rule bg-sunken/60">
              <tr>
                <th scope="col" className={th}>Person</th>
                <th scope="col" className={th}>Role</th>
                <th scope="col" className={th}>Joined</th>
                <th scope="col" className={th}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => {
                const who = m.fullName ?? m.email ?? "Member";
                const self = m.userId === session.userId;
                // Owners aren't edited here in v1 (no ownership transfer); everyone else follows checkMemberChange.
                const editable = m.role !== "owner" && checkMemberChange(workspace.role, m.role, null) === "ok";
                return (
                  <tr key={m.userId} className="border-b border-rule last:border-0">
                    <td className="px-4 py-3">
                      <div className="flex flex-col">
                        <span className="font-medium">{who}{self ? " (you)" : ""}</span>
                        {m.fullName && m.email && <span className="text-muted">{m.email}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {editable && m.role !== "owner" ? <MemberRoleForm userId={m.userId} role={m.role} roles={roles} who={who} /> : capitalize(m.role)}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{formatDate(m.joinedAt)}</td>
                    <td className="px-4 py-2 text-right">
                      {editable && (
                        <ConfirmAction
                          trigger="Remove"
                          triggerLabel={`Remove ${who}`}
                          title={`Remove ${who}?`}
                          description={
                            self
                              ? "You'll lose access to this workspace right away."
                              : "They lose access to this workspace right away. You can invite them again later."
                          }
                          confirmLabel="Remove member"
                          action={removeMemberAction.bind(null, m.userId)}
                          successMessage={`${who} removed`}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {invites.length > 0 && (
        <section aria-labelledby="invites-heading" className="flex flex-col gap-3">
          <h2 id="invites-heading" className="text-[15px] font-semibold">Pending invites</h2>
          <div className="relative overflow-x-auto rounded-md border border-rule bg-surface">
            <table className="w-full min-w-[560px] text-sm">
              <caption className="sr-only">Pending invites</caption>
              <thead className="border-b border-rule bg-sunken/60">
                <tr>
                  <th scope="col" className={th}>Email</th>
                  <th scope="col" className={th}>Role</th>
                  <th scope="col" className={th}>Expires</th>
                  <th scope="col" className={th}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {invites.map((i) => (
                  <tr key={i.id} className="border-b border-rule last:border-0">
                    <td className="px-4 py-3">{i.email}</td>
                    <td className="px-4 py-3">{capitalize(i.role)}</td>
                    <td className="px-4 py-3 tabular-nums">{formatDate(i.expiresAt)}</td>
                    <td className="px-4 py-2 text-right">
                      <ConfirmAction
                        trigger="Revoke"
                        triggerLabel={`Revoke invite for ${i.email}`}
                        title={`Revoke the invite for ${i.email}?`}
                        description="The link stops working right away and the seat is freed."
                        confirmLabel="Revoke invite"
                        action={revokeInvitationAction.bind(null, i.id)}
                        successMessage="Invite revoked"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
