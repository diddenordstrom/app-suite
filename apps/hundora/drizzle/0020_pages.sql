ALTER TABLE `books` ADD `pages` integer;--> statement-breakpoint
ALTER TABLE `readings` ADD `pages` integer;--> statement-breakpoint
-- Asked for once more when somebody opens the book or their statistics, now for the pages too.
UPDATE `books` SET `about_at` = NULL;