ALTER TABLE `content_items` ADD `ai_assisted` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `content_revisions` ADD `ai_assisted` integer DEFAULT 0 NOT NULL;