CREATE TABLE `pick_ways` (
	`pick_id` integer NOT NULL,
	`reader_id` integer NOT NULL,
	`way` text NOT NULL,
	PRIMARY KEY(`pick_id`, `reader_id`),
	FOREIGN KEY (`pick_id`) REFERENCES `picks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `reader_libraries` (
	`reader_id` integer PRIMARY KEY NOT NULL,
	`library` text NOT NULL,
	`name` text NOT NULL,
	`town` text NOT NULL,
	FOREIGN KEY (`reader_id`) REFERENCES `readers`(`id`) ON UPDATE no action ON DELETE cascade
);
