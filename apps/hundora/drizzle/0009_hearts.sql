CREATE TABLE `hearts` (
	`writer_id` integer NOT NULL,
	`book_id` integer NOT NULL,
	`reader_id` integer NOT NULL,
	PRIMARY KEY(`writer_id`, `book_id`, `reader_id`),
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`writer_id`,`book_id`) REFERENCES `readings`(`reader_id`,`book_id`) ON UPDATE cascade ON DELETE cascade
);
