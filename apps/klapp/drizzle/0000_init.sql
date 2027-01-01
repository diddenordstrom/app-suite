CREATE TABLE `draws` (
	`id` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`rules` text NOT NULL,
	`date` text,
	`price` text,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `draws_token_unique` ON `draws` (`token`);--> statement-breakpoint
CREATE TABLE `people` (
	`id` text PRIMARY KEY NOT NULL,
	`draw_id` text NOT NULL,
	`token` text NOT NULL,
	`name` text NOT NULL,
	`position` integer NOT NULL,
	`is_tomte` integer DEFAULT false NOT NULL,
	`recipient_id` text NOT NULL,
	`opened_at` integer,
	`sealed` integer DEFAULT true NOT NULL,
	`gone` text,
	`bought` integer DEFAULT false NOT NULL,
	`helper_id` text,
	`helper_name` text,
	`owes` integer,
	`paid` integer DEFAULT false NOT NULL,
	`wishes` text NOT NULL,
	FOREIGN KEY (`draw_id`) REFERENCES `draws`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `people_token_unique` ON `people` (`token`);--> statement-breakpoint
CREATE INDEX `people_draw` ON `people` (`draw_id`);