CREATE TABLE `apple_push` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`token_enc` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_push_at` integer,
	`last_body` text,
	`last_result` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `apple_push_token` ON `apple_push` (`token_hash`);