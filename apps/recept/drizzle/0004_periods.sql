CREATE TABLE `periods` (
	`household_id` integer NOT NULL,
	`start` text NOT NULL,
	PRIMARY KEY(`household_id`, `start`),
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `push_keys` (
	`id` integer PRIMARY KEY NOT NULL,
	`public_key` text NOT NULL,
	`private_key` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`lang` text DEFAULT 'sv' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE TABLE `reminders` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`time` text NOT NULL,
	`sent_on` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `households` ADD `prefs` text;--> statement-breakpoint
ALTER TABLE `meals` ADD `fresh_sent_at` integer;--> statement-breakpoint
ALTER TABLE `meals` ADD `thawed_at` integer;--> statement-breakpoint
ALTER TABLE `recipes` ADD `difficulty` text;--> statement-breakpoint
UPDATE `meals` SET `fresh_sent_at` = `sent_at`;--> statement-breakpoint
-- "enkel" was a tag; it is a step on the scale now.
UPDATE `recipes` SET `difficulty` = 'easy', `tags` = (SELECT json_group_array(`value`) FROM json_each(`recipes`.`tags`) WHERE `value` <> 'enkel') WHERE EXISTS (SELECT 1 FROM json_each(`recipes`.`tags`) WHERE `value` = 'enkel');
