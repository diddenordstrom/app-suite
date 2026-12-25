ALTER TABLE `notes` ADD `remind_at` integer;--> statement-breakpoint
ALTER TABLE `notes` ADD `reminded_at` integer;--> statement-breakpoint
CREATE INDEX `notes_remind` ON `notes` (`remind_at`);--> statement-breakpoint
-- From here on "every" is empty until the user has answered whether to keep in touch. Those who are there already keep
-- the rhythm they have had, also the ones who were only a tag.
UPDATE `people` SET `every` = 90 WHERE `every` IS NULL;--> statement-breakpoint
INSERT OR IGNORE INTO `people` (`user_id`, `key`, `tag`, `every`, `added_at`)
SELECT n.`user_id`, t.`key`, min(t.`label`), 90, min(n.`created_at`) FROM `note_tags` t JOIN `notes` n ON n.`id` = t.`note_id`
WHERE substr(t.`key`, 1, 1) = '@' GROUP BY n.`user_id`, t.`key`;
