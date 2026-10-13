CREATE TYPE "public"."public_scan_status" AS ENUM('queued', 'running', 'done', 'failed');--> statement-breakpoint
CREATE TABLE "public_scans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"origin" text NOT NULL,
	"ip_hash" text,
	"user_id" uuid,
	"status" "public_scan_status" DEFAULT 'queued' NOT NULL,
	"pages_total" integer DEFAULT 0 NOT NULL,
	"pages_done" integer DEFAULT 0 NOT NULL,
	"scoring_version" text NOT NULL,
	"result" jsonb,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "public_scans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public_scans" ADD CONSTRAINT "public_scans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "public_scans_origin_created_idx" ON "public_scans" USING btree ("origin","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "public_scans_created_idx" ON "public_scans" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "public_scans_user_idx" ON "public_scans" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "public_scans_status_created_idx" ON "public_scans" USING btree ("status","created_at");