CREATE TABLE `club_goals` (
	`club_id` integer NOT NULL,
	`year` integer NOT NULL,
	`target` integer NOT NULL,
	PRIMARY KEY(`club_id`, `year`),
	FOREIGN KEY (`club_id`) REFERENCES `clubs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `goal_clubs` (
	`reader_id` integer NOT NULL,
	`year` integer NOT NULL,
	`club_id` integer NOT NULL,
	PRIMARY KEY(`reader_id`, `year`, `club_id`),
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`club_id`) REFERENCES `clubs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `goals` (
	`reader_id` integer NOT NULL,
	`year` integer NOT NULL,
	`target` integer NOT NULL,
	PRIMARY KEY(`reader_id`, `year`),
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade
);
