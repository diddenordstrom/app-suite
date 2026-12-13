CREATE TABLE `activity_shoes` (
	`user_id` integer NOT NULL,
	`activity_id` text NOT NULL,
	`shoe_id` text NOT NULL,
	PRIMARY KEY(`user_id`, `activity_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `activity_shoes_shoe` ON `activity_shoes` (`user_id`,`shoe_id`);--> statement-breakpoint
ALTER TABLE `shoes` ADD `is_default` integer DEFAULT false NOT NULL;