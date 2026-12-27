CREATE TABLE `excluded_recipes` (
	`household_id` integer NOT NULL,
	`recipe_id` integer NOT NULL,
	PRIMARY KEY(`household_id`, `recipe_id`),
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE cascade
);

--> statement-breakpoint
-- What was hidden before stays out: someone in the household said "no", and nobody "again".
INSERT INTO `excluded_recipes` (`household_id`, `recipe_id`) SELECT m.`household_id`, r.`recipe_id` FROM `reviews` r JOIN `members` m ON m.`user_id` = r.`user_id` GROUP BY m.`household_id`, r.`recipe_id` HAVING sum(r.`verdict` = 'no') > 0 AND coalesce(sum(r.`verdict` = 'again'), 0) = 0;
