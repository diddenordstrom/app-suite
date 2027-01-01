CREATE TABLE `favourite_recipes` (
	`household_id` integer NOT NULL,
	`recipe_id` integer NOT NULL,
	PRIMARY KEY(`household_id`, `recipe_id`),
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE cascade
);
