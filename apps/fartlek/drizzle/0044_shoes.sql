CREATE TABLE `shoes` (
	`user_id` integer NOT NULL,
	`id` text NOT NULL,
	`source` text NOT NULL,
	`name` text NOT NULL,
	`model` text,
	`distance_m` real DEFAULT 0 NOT NULL,
	`limit_m` real,
	`first_used` text,
	`retired` integer DEFAULT false NOT NULL,
	`fetched_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
