CREATE TABLE `gym_exercises` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`name` text NOT NULL,
	`load` text NOT NULL,
	`pattern` text NOT NULL,
	`step` real NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gym_exercises_user_name` ON `gym_exercises` (`user_id`,`name`);--> statement-breakpoint
CREATE TABLE `gym_routines` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`name` text NOT NULL,
	`tag` text DEFAULT 'other' NOT NULL,
	`layout` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `gym_routines_user` ON `gym_routines` (`user_id`);--> statement-breakpoint
ALTER TABLE `gym_sessions` ADD `routine_id` integer REFERENCES gym_routines(id) ON DELETE set null;