CREATE TABLE `channel_slides` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`channel_id` integer NOT NULL,
	`slide_id` integer NOT NULL,
	`position` integer NOT NULL,
	`duration_ms` integer,
	`is_enabled` integer DEFAULT true NOT NULL,
	`valid_from` integer,
	`valid_to` integer,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`slide_id`) REFERENCES `slides`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `channel_slides_channel_idx` ON `channel_slides` (`channel_id`,`position`);--> statement-breakpoint
CREATE INDEX `channel_slides_slide_idx` ON `channel_slides` (`slide_id`);--> statement-breakpoint
CREATE TABLE `channels` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`layout` text NOT NULL,
	`layout_options` text NOT NULL,
	`background` text DEFAULT '#000000' NOT NULL,
	`search_text` text DEFAULT '' NOT NULL,
	`created_by` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `channels_slug_unique` ON `channels` (`slug`);--> statement-breakpoint
CREATE INDEX `channels_name_idx` ON `channels` (`name`);--> statement-breakpoint
CREATE INDEX `channels_updated_idx` ON `channels` (`updated_at`);--> statement-breakpoint
CREATE TABLE `screens` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`public_key` text NOT NULL,
	`width` integer DEFAULT 1920 NOT NULL,
	`height` integer DEFAULT 1080 NOT NULL,
	`orientation` text DEFAULT 'landscape' NOT NULL,
	`default_channel_id` integer,
	`last_seen_at` integer,
	`last_ip` text,
	`player_info` text,
	`search_text` text DEFAULT '' NOT NULL,
	`created_by` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`default_channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `screens_slug_unique` ON `screens` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `screens_public_key_unique` ON `screens` (`public_key`);--> statement-breakpoint
CREATE INDEX `screens_name_idx` ON `screens` (`name`);--> statement-breakpoint
CREATE INDEX `screens_channel_idx` ON `screens` (`default_channel_id`);