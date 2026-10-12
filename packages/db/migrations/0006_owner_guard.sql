create or replace function app.guard_owner_role() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid := coalesce(new.workspace_id, old.workspace_id);
  actor uuid := (select auth.uid());
begin
  -- A signed-in user who is not an owner of this workspace can never grant, change, or remove the owner role.
  -- (Server-side services run without a user identity and enforce this in code.)
  if actor is not null and not exists (
    select 1 from public.workspace_members m where m.workspace_id = ws and m.user_id = actor and m.role = 'owner'
  ) then
    if (tg_op <> 'DELETE' and new.role = 'owner') or (tg_op <> 'INSERT' and old.role = 'owner') then
      raise exception 'only an owner can change the owner role' using errcode = '42501';
    end if;
  end if;

  -- Every workspace keeps at least one owner (not checked when the workspace itself is being deleted).
  if tg_op <> 'INSERT' and old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner')
    and exists (select 1 from public.workspaces w where w.id = old.workspace_id)
    and not exists (
      select 1 from public.workspace_members m
      where m.workspace_id = old.workspace_id and m.role = 'owner' and m.user_id <> old.user_id
    ) then
    raise exception 'a workspace must keep at least one owner' using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
--> statement-breakpoint
revoke all on function app.guard_owner_role() from public;
--> statement-breakpoint
drop trigger if exists guard_owner_role on public.workspace_members;
--> statement-breakpoint
create trigger guard_owner_role
  before insert or update or delete on public.workspace_members
  for each row execute function app.guard_owner_role();
