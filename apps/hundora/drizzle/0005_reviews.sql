CREATE TABLE `reviews` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`book_id` integer NOT NULL,
	`added_by` integer,
	`outlet` text NOT NULL,
	`critic` text,
	`rating` integer,
	`quote` text,
	`spoils` integer DEFAULT false NOT NULL,
	`url` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`added_by`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reviews_once` ON `reviews` (`book_id`,`url`);--> statement-breakpoint
ALTER TABLE `books` ADD `world_rating` real;--> statement-breakpoint
ALTER TABLE `books` ADD `world_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `books` ADD `world_at` integer;