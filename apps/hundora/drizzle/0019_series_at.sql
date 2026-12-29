ALTER TABLE `books` ADD `series_at` integer;--> statement-breakpoint
-- Some got the original title, and perhaps the back, of the second volume. They are asked for again when somebody opens the book.
UPDATE `books` SET `original` = NULL, `about_at` = NULL, `blurb_from` = NULL;