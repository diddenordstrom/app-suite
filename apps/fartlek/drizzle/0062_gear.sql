PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_activity_shoes` (
	`user_id` integer NOT NULL,
	`activity_id` text NOT NULL,
	`shoe_id` text NOT NULL,
	`via` text,
	PRIMARY KEY(`user_id`, `activity_id`, `shoe_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_activity_shoes`("user_id", "activity_id", "shoe_id", "via") SELECT "user_id", "activity_id", "shoe_id", NULL FROM `activity_shoes`;--> statement-breakpoint
DROP TABLE `activity_shoes`;--> statement-breakpoint
ALTER TABLE `__new_activity_shoes` RENAME TO `activity_shoes`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `activity_shoes_shoe` ON `activity_shoes` (`user_id`,`shoe_id`);--> statement-breakpoint
ALTER TABLE `shoes` ADD `kind` text DEFAULT 'shoes' NOT NULL;--> statement-breakpoint
ALTER TABLE `shoes` ADD `unit` text DEFAULT 'km' NOT NULL;--> statement-breakpoint
ALTER TABLE `shoes` ADD `default_sports` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `shoes` ADD `host_id` text;--> statement-breakpoint
UPDATE `shoes` SET `default_sports` = 'run' WHERE `is_default` = 1;