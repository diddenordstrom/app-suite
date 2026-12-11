CREATE TABLE `strava_accounts` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`athlete_id` text NOT NULL,
	`athlete_name` text,
	`access_enc` text NOT NULL,
	`refresh_enc` text NOT NULL,
	`expires_at` integer NOT NULL,
	`scope` text,
	`connected_at` integer NOT NULL,
	`last_sync_at` integer,
	`sync_error` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
