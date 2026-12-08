CREATE TABLE `body_weights` (
	`user_id` integer NOT NULL,
	`date` text NOT NULL,
	`kg` real NOT NULL,
	PRIMARY KEY(`user_id`, `date`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
