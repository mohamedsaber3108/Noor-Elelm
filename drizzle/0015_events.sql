CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`at` integer NOT NULL,
	`version` text NOT NULL,
	`user_id` text NOT NULL,
	`ref` text,
	`ok` integer,
	`consent` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `events_name_at_idx` ON `events` (`name`,`at`);--> statement-breakpoint
CREATE INDEX `events_user_idx` ON `events` (`user_id`);