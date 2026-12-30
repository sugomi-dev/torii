CREATE TABLE `notes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`repo` text NOT NULL,
	`text` text NOT NULL,
	`source` text NOT NULL,
	`run_id` text,
	`number` integer,
	`at` integer NOT NULL,
	`removed` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `notes_by_repo` ON `notes` (`repo`);--> statement-breakpoint
CREATE TABLE `studies` (
	`repo` text PRIMARY KEY NOT NULL,
	`studied_at` integer NOT NULL
);
