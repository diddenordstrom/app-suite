CREATE TABLE `thoughts` (
	`reader_id` integer NOT NULL,
	`book_id` integer NOT NULL,
	`seen` text DEFAULT '[]' NOT NULL,
	`felt` text DEFAULT '' NOT NULL,
	`because` text DEFAULT '' NOT NULL,
	`example` text DEFAULT '' NOT NULL,
	`text` text DEFAULT '' NOT NULL,
	`spoils` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`reader_id`, `book_id`),
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `sittings` ADD `page_start` integer;