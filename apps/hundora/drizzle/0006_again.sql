CREATE TABLE `past_readings` (
	`reader_id` integer NOT NULL,
	`book_id` integer NOT NULL,
	`nth` integer NOT NULL,
	`status` text NOT NULL,
	`started_on` text,
	`ended_on` text,
	`rating` integer,
	`ended_at` integer,
	PRIMARY KEY(`reader_id`, `book_id`, `nth`),
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `past_readings_ended` ON `past_readings` (`ended_at`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_progress` (
	`reader_id` integer NOT NULL,
	`book_id` integer NOT NULL,
	`nth` integer DEFAULT 1 NOT NULL,
	`day` text NOT NULL,
	`pos` integer NOT NULL,
	PRIMARY KEY(`reader_id`, `book_id`, `nth`, `day`),
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_progress`("reader_id", "book_id", "nth", "day", "pos") SELECT "reader_id", "book_id", 1, "day", "pos" FROM `progress`;--> statement-breakpoint
DROP TABLE `progress`;--> statement-breakpoint
ALTER TABLE `__new_progress` RENAME TO `progress`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
ALTER TABLE `readings` ADD `nth` integer DEFAULT 1 NOT NULL;