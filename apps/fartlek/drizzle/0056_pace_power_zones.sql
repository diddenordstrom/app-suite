CREATE TABLE `cp_tests` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`date` text NOT NULL,
	`kind` text NOT NULL,
	`inputs` text NOT NULL,
	`cp` real NOT NULL,
	`w_prime_j` real NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `cp_tests_user_date` ON `cp_tests` (`user_id`,`date`);--> statement-breakpoint
CREATE TABLE `power_efforts` (
	`user_id` integer NOT NULL,
	`activity_id` text NOT NULL,
	`date` text NOT NULL,
	`duration_s` integer NOT NULL,
	`watts` real NOT NULL,
	`start_s` integer NOT NULL,
	PRIMARY KEY(`user_id`, `activity_id`, `duration_s`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `power_efforts_user_date` ON `power_efforts` (`user_id`,`date`);--> statement-breakpoint
ALTER TABLE `activities` ADD `avg_power` real;--> statement-breakpoint
ALTER TABLE `activities` ADD `norm_power` real;--> statement-breakpoint
ALTER TABLE `activity_bands` ADD `pz1` real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `activity_bands` ADD `pz2` real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `activity_bands` ADD `pz3` real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `activity_bands` ADD `pz4` real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `activity_bands` ADD `pz5` real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `activity_bands` ADD `wz1` real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `activity_bands` ADD `wz2` real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `activity_bands` ADD `wz3` real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `activity_bands` ADD `wz4` real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `activity_bands` ADD `wz5` real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `activity_bands` ADD `pace_key` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `activity_bands` ADD `power_key` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `pace_zones` text;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `power` text;