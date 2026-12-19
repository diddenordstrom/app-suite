CREATE TABLE `injury_offers` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`dismissed_on` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
