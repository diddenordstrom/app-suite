CREATE TABLE `series` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `series_parts` (
	`book_id` integer PRIMARY KEY NOT NULL,
	`series_id` integer NOT NULL,
	`num` real NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`series_id`) REFERENCES `series`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `series_parts_series` ON `series_parts` (`series_id`,`num`);--> statement-breakpoint
ALTER TABLE `books` ADD `blurb` text;