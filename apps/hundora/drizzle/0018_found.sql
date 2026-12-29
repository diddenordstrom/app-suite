CREATE TABLE `found_books` (
	`key` text PRIMARY KEY NOT NULL,
	`found` text NOT NULL,
	`also` text
);
--> statement-breakpoint
CREATE TABLE `found_covers` (
	`id` integer PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`data` blob NOT NULL
);
