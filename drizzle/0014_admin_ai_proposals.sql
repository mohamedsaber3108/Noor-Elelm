CREATE TABLE `admin_ai_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`admin_id` text NOT NULL,
	`role` text NOT NULL,
	`tool` text NOT NULL,
	`kind` text NOT NULL,
	`args_json` text NOT NULL,
	`args_hash` text NOT NULL,
	`diff_preview_json` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`needs_step_up` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`confirmed_at` integer,
	`result_json` text,
	`ai_run_id` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `admin_ai_proposals_admin_idx` ON `admin_ai_proposals` (`admin_id`,`status`,`expires_at`);--> statement-breakpoint
CREATE TABLE `admin_ai_usage` (
	`id` text PRIMARY KEY NOT NULL,
	`admin_id` text NOT NULL,
	`day` text NOT NULL,
	`tool` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `admin_ai_usage_admin_day_idx` ON `admin_ai_usage` (`admin_id`,`day`);--> statement-breakpoint
CREATE INDEX `admin_ai_usage_admin_time_idx` ON `admin_ai_usage` (`admin_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `editorial_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`target_kind` text NOT NULL,
	`target_id` text NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`ai_assisted` integer DEFAULT 1 NOT NULL,
	`created_by` text NOT NULL,
	`proposal_id` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX `editorial_notes_target_idx` ON `editorial_notes` (`target_kind`,`target_id`);--> statement-breakpoint
ALTER TABLE `admin_requests` ADD `assigned_to` text;