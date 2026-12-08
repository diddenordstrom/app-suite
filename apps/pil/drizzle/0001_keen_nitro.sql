CREATE TABLE `trainings` (
	`id` text PRIMARY KEY NOT NULL,
	`gang_id` text NOT NULL,
	`player_id` text NOT NULL,
	`mode` text NOT NULL,
	`options` text NOT NULL,
	`events` text NOT NULL,
	`started_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`finished_at` integer,
	`score` integer,
	FOREIGN KEY (`gang_id`) REFERENCES `gangs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `trainings_gang_updated` ON `trainings` (`gang_id`,`updated_at`);