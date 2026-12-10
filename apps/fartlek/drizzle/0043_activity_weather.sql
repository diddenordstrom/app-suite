CREATE TABLE `activity_weather` (
	`user_id` integer NOT NULL,
	`activity_id` text NOT NULL,
	`status` text NOT NULL,
	`source` text,
	`fetched_at` integer NOT NULL,
	`tries` integer DEFAULT 1 NOT NULL,
	`error` text,
	`temp_c` real,
	`temp_start_c` real,
	`temp_end_c` real,
	`dew_c` real,
	`humidity` integer,
	`feels_c` real,
	`wind_ms` real,
	`gust_ms` real,
	`wind_dir` integer,
	`precip_mm` real,
	`cloud_pct` integer,
	`samples` text,
	PRIMARY KEY(`user_id`, `activity_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `user_settings` ADD `weather` integer DEFAULT false NOT NULL;