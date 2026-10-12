ALTER TABLE "invitations" ADD CONSTRAINT "invitations_role_not_owner" CHECK ("invitations"."role" <> 'owner');--> statement-breakpoint
DROP POLICY "invitations_all_owner_admin" ON "invitations" CASCADE;--> statement-breakpoint
DROP POLICY "members_insert_owner_admin" ON "workspace_members" CASCADE;--> statement-breakpoint
DROP POLICY "members_update_owner_admin" ON "workspace_members" CASCADE;--> statement-breakpoint
DROP POLICY "members_delete_owner_admin" ON "workspace_members" CASCADE;--> statement-breakpoint
CREATE POLICY "invitations_select_owner_admin" ON "invitations" AS PERMISSIVE FOR SELECT TO "authenticated" USING (app.has_role("invitations"."workspace_id", array['owner','admin']));