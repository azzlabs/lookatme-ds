CREATE TABLE `slide_refs` (
	`slide_id` integer NOT NULL,
	`ref_slide_id` integer NOT NULL,
	`count` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`slide_id`, `ref_slide_id`),
	FOREIGN KEY (`slide_id`) REFERENCES `slides`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`ref_slide_id`) REFERENCES `slides`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `slide_refs_ref_idx` ON `slide_refs` (`ref_slide_id`);