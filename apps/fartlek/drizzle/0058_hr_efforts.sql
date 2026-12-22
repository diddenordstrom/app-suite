CREATE TABLE `hr_efforts` (
	`user_id` integer NOT NULL,
	`activity_id` text NOT NULL,
	`date` text NOT NULL,
	`duration_s` integer NOT NULL,
	`bpm` real NOT NULL,
	`start_s` integer NOT NULL,
	PRIMARY KEY(`user_id`, `activity_id`, `duration_s`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `hr_efforts_user_date` ON `hr_efforts` (`user_id`,`date`);