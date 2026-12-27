ALTER TABLE `users` ADD `language` text DEFAULT 'en' NOT NULL;--> statement-breakpoint
-- Installations created before i18n were Italian-only: keep their users and screens in Italian.
UPDATE `users` SET `language` = 'it';--> statement-breakpoint
INSERT OR IGNORE INTO `settings` (`key`, `value`) SELECT 'screen_language', '"it"' WHERE EXISTS (SELECT 1 FROM `users`);
