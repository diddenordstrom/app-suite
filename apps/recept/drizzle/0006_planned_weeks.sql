-- A row was two weeks from a day; it is one week, by its Monday. A Sunday, from the first version, is the week after it.
INSERT OR IGNORE INTO `periods` (`household_id`, `start`) SELECT `household_id`, date(`start`, 'weekday 1', '+7 days') FROM `periods`;
--> statement-breakpoint
INSERT OR IGNORE INTO `periods` (`household_id`, `start`) SELECT `household_id`, date(`start`, 'weekday 1') FROM `periods`;
--> statement-breakpoint
DELETE FROM `periods` WHERE strftime('%w', `start`) <> '1';
