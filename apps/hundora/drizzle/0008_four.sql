CREATE TABLE `favourites` (
	`reader_id` integer NOT NULL,
	`place` integer NOT NULL,
	`book_id` integer NOT NULL,
	PRIMARY KEY(`reader_id`, `place`),
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `favourites_once` ON `favourites` (`reader_id`,`book_id`);