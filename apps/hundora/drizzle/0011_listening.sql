CREATE TABLE `heard` (
	`reader_id` integer NOT NULL,
	`item_id` text NOT NULL,
	`book_id` integer NOT NULL,
	`tracks` text NOT NULL,
	`time` real NOT NULL,
	`progress` real NOT NULL,
	`finished` integer NOT NULL,
	`skip` integer,
	`follow` integer DEFAULT true NOT NULL,
	`started_at` integer,
	`at` integer NOT NULL,
	PRIMARY KEY(`reader_id`, `item_id`),
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `heard_book` ON `heard` (`reader_id`,`book_id`);--> statement-breakpoint
CREATE TABLE `listening` (
	`reader_id` integer PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`key_enc` text NOT NULL,
	`moves` integer DEFAULT true NOT NULL,
	`shelves` integer DEFAULT true NOT NULL,
	`asks` integer DEFAULT true NOT NULL,
	`checked_at` integer,
	`error` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade
);
