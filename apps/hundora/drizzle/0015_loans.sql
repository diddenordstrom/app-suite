CREATE TABLE `copies` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`book_id` integer NOT NULL,
	`owner_id` integer NOT NULL,
	`given_on` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `copies_book` ON `copies` (`book_id`);--> statement-breakpoint
CREATE INDEX `copies_owner` ON `copies` (`owner_id`);--> statement-breakpoint
CREATE TABLE `copy_clubs` (
	`reader_id` integer NOT NULL,
	`club_id` integer NOT NULL,
	PRIMARY KEY(`reader_id`, `club_id`),
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`club_id`) REFERENCES `clubs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `copy_holders` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`copy_id` integer NOT NULL,
	`reader_id` integer,
	`since` text,
	`bought` integer DEFAULT false NOT NULL,
	`queued_at` integer,
	FOREIGN KEY (`copy_id`) REFERENCES `copies`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `copy_holders_copy` ON `copy_holders` (`copy_id`);--> statement-breakpoint
CREATE INDEX `copy_holders_reader` ON `copy_holders` (`reader_id`);--> statement-breakpoint
CREATE TABLE `copy_queue` (
	`copy_id` integer NOT NULL,
	`reader_id` integer NOT NULL,
	`at` integer NOT NULL,
	PRIMARY KEY(`copy_id`, `reader_id`),
	FOREIGN KEY (`copy_id`) REFERENCES `copies`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `copy_queue_reader` ON `copy_queue` (`reader_id`);