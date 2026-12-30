CREATE TABLE `note_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`note_id` integer NOT NULL,
	`role` text NOT NULL,
	`engine` text NOT NULL,
	`text` text NOT NULL,
	`status` text NOT NULL,
	`change` text,
	FOREIGN KEY (`note_id`) REFERENCES `notes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `messages_by_note` ON `note_messages` (`note_id`);