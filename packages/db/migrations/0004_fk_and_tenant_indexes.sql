CREATE INDEX "invitations_workspace_idx" ON "invitations" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "invitations_invited_by_idx" ON "invitations" USING btree ("invited_by");--> statement-breakpoint
CREATE INDEX "addons_workspace_idx" ON "addons" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "code_redemptions_workspace_idx" ON "code_redemptions" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "code_redemptions_user_idx" ON "code_redemptions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "entitlements_access_code_idx" ON "entitlements" USING btree ("access_code_id");