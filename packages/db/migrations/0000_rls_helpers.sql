create schema if not exists app;
--> statement-breakpoint
grant usage on schema app to authenticated;
--> statement-breakpoint
create or replace function app.is_member(ws uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  );
end;
$$;
--> statement-breakpoint
create or replace function app.has_role(ws uuid, roles text[]) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid()) and m.role::text = any(roles)
  );
end;
$$;
--> statement-breakpoint
create or replace function app.shares_workspace(other uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (
    select 1 from public.workspace_members a
    join public.workspace_members b on a.workspace_id = b.workspace_id
    where a.user_id = (select auth.uid()) and b.user_id = other
  );
end;
$$;
--> statement-breakpoint
revoke all on function app.is_member(uuid), app.has_role(uuid, text[]), app.shares_workspace(uuid) from public;
--> statement-breakpoint
grant execute on function app.is_member(uuid), app.has_role(uuid, text[]), app.shares_workspace(uuid) to authenticated;
