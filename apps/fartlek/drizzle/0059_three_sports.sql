CREATE TABLE `activity_lengths` (
	`user_id` integer NOT NULL,
	`activity_id` text NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`user_id`, `activity_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
DROP INDEX `thresholds_user_date`;--> statement-breakpoint
ALTER TABLE `thresholds` ADD `sport` text DEFAULT 'run' NOT NULL;--> statement-breakpoint
ALTER TABLE `thresholds` ADD `ftp` real;--> statement-breakpoint
ALTER TABLE `thresholds` ADD `css` real;--> statement-breakpoint
ALTER TABLE `thresholds` ADD `test` text;--> statement-breakpoint
CREATE UNIQUE INDEX `thresholds_user_sport_date` ON `thresholds` (`user_id`,`sport`,`effective_date`);--> statement-breakpoint
ALTER TABLE `activities` ADD `swim_s` real;--> statement-breakpoint
ALTER TABLE `activities` ADD `pool_m` real;--> statement-breakpoint
ALTER TABLE `blocks` ADD `goal_min` integer;--> statement-breakpoint
ALTER TABLE `blocks` ADD `goal_sports` text;--> statement-breakpoint
ALTER TABLE `hr_efforts` ADD `sport` text DEFAULT 'run' NOT NULL;--> statement-breakpoint
ALTER TABLE `laps` ADD `avg_power` real;--> statement-breakpoint
ALTER TABLE `laps` ADD `norm_power` real;--> statement-breakpoint
ALTER TABLE `laps` ADD `max_power` real;--> statement-breakpoint
ALTER TABLE `laps` ADD `swim_s` real;--> statement-breakpoint
ALTER TABLE `laps` ADD `active_lengths` integer;--> statement-breakpoint
ALTER TABLE `laps` ADD `stroke` text;--> statement-breakpoint
ALTER TABLE `power_efforts` ADD `sport` text DEFAULT 'run' NOT NULL;--> statement-breakpoint
ALTER TABLE `races` ADD `kind` text DEFAULT 'run' NOT NULL;--> statement-breakpoint
ALTER TABLE `races` ADD `legs` text;--> statement-breakpoint
ALTER TABLE `session_templates` ADD `sport` text;--> statement-breakpoint
ALTER TABLE `session_templates` ADD `effort` text;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `sports` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `sport_zones` text;--> statement-breakpoint
ALTER TABLE `workouts` ADD `effort` text;--> statement-breakpoint
ALTER TABLE `workouts` ADD `brick_of` integer;