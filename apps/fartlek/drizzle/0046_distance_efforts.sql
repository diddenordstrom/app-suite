CREATE TABLE `distance_efforts` (
	`user_id` integer NOT NULL,
	`activity_id` text NOT NULL,
	`date` text NOT NULL,
	`distance_m` real NOT NULL,
	`time_s` real NOT NULL,
	`start_s` integer NOT NULL,
	`gap_time_s` real,
	`fine` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`user_id`, `activity_id`, `distance_m`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `distance_efforts_user_date` ON `distance_efforts` (`user_id`,`date`);