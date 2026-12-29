CREATE TABLE `day_goal_steps` (
	`reader_id` integer NOT NULL,
	`day` text NOT NULL,
	`minutes` integer NOT NULL,
	PRIMARY KEY(`reader_id`, `day`),
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `day_goals` (
	`reader_id` integer PRIMARY KEY NOT NULL,
	`minutes` integer NOT NULL,
	`days` text NOT NULL,
	`listens` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `listened` (
	`reader_id` integer NOT NULL,
	`session_id` text NOT NULL,
	`book_id` integer,
	`day` text NOT NULL,
	`started_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`seconds` integer NOT NULL,
	PRIMARY KEY(`reader_id`, `session_id`),
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `sittings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`reader_id` integer NOT NULL,
	`book_id` integer,
	`day` text NOT NULL,
	`started_at` integer NOT NULL,
	`running_since` integer,
	`seconds` integer DEFAULT 0 NOT NULL,
	`ended_at` integer,
	`by_hand` integer DEFAULT false NOT NULL,
	`pos_before` integer,
	`page_before` integer,
	`page_after` integer,
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `sittings_reader` ON `sittings` (`reader_id`,`day`);--> statement-breakpoint
ALTER TABLE `readings` ADD `page` integer;--> statement-breakpoint
ALTER TABLE `readings` ADD `by_page` integer DEFAULT false NOT NULL;