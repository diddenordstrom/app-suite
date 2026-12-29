CREATE TABLE `gone_from` (
	`club_id` integer NOT NULL,
	`reader_id` integer NOT NULL,
	PRIMARY KEY(`club_id`, `reader_id`),
	FOREIGN KEY (`club_id`) REFERENCES `clubs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `readers` ADD `removed_at` integer;