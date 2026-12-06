ALTER TABLE `intervals_accounts` ADD `pull` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `intervals_accounts` ADD `last_sync_at` integer;--> statement-breakpoint
ALTER TABLE `intervals_accounts` ADD `sync_error` text;