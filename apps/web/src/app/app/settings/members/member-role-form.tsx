"use client";
import type { InviteRole } from "@svp/core";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { capitalize } from "@/lib/format";
import { changeRoleAction, type RoleState } from "./actions";

export function MemberRoleForm({ userId, role, roles, who }: { userId: string; role: InviteRole; roles: readonly InviteRole[]; who: string }) {
  const [state, action, pending] = useActionState<RoleState, FormData>(changeRoleAction, { status: "idle" });
  useEffect(() => {
    if (state.status === "saved") toast.success(`${who}: ${state.message}`);
    if (state.status === "error" && state.message) toast.error(state.message);
  }, [state, who]);
  // Keep the current role selectable even if the plan no longer offers it (after a downgrade).
  const options = roles.includes(role) ? roles : [role, ...roles];
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      <label htmlFor={`role-${userId}`} className="sr-only">Role for {who}</label>
      <select id={`role-${userId}`} name="role" defaultValue={role} className={cn(inputClass, "h-8 w-28 text-[13px]")}>
        {options.map((r) => (
          <option key={r} value={r}>{capitalize(r)}</option>
        ))}
      </select>
      <Button type="submit" intent="secondary" size="sm" disabled={pending} aria-label={`Save role for ${who}`}>Save</Button>
    </form>
  );
}
