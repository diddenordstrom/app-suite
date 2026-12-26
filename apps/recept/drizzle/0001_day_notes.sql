CREATE TABLE `day_notes` (
	`household_id` integer NOT NULL,
	`date` text NOT NULL,
	`kind` text NOT NULL,
	PRIMARY KEY(`household_id`, `date`),
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade
);
