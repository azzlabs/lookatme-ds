CREATE TABLE `schedules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`screen_id` integer NOT NULL,
	`channel_id` integer NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`priority` integer DEFAULT 0 NOT NULL,
	`days_of_week` integer DEFAULT 127 NOT NULL,
	`start_time` text,
	`end_time` text,
	`start_date` text,
	`end_date` text,
	`is_enabled` integer DEFAULT true NOT NULL,
	`search_text` text DEFAULT '' NOT NULL,
	`created_by` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`screen_id`) REFERENCES `screens`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `schedules_screen_idx` ON `schedules` (`screen_id`);--> statement-breakpoint
CREATE INDEX `schedules_channel_idx` ON `schedules` (`channel_id`);