ALTER TABLE `user_settings` ADD `level` text;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `approach` text DEFAULT 'normal' NOT NULL;