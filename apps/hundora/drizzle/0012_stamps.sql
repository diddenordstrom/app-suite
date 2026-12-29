CREATE TABLE `own_stamps` (
	`reader_id` integer NOT NULL,
	`text` text NOT NULL,
	`spoils` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`reader_id`, `text`),
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `readings` ADD `stamps` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
-- The one stamp there was goes first among the two there are now. All six old words are still words in the app.
UPDATE `readings` SET `stamps` = json_array(json_object('key', `feel`)) WHERE `feel` IS NOT NULL;
