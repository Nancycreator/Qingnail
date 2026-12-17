CREATE TABLE `merchant_links` (
	`hash` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`version` integer NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `merchant_link_owner` ON `merchant_links` (`owner`);--> statement-breakpoint
CREATE INDEX `merchant_link_expiry` ON `merchant_links` (`expires`);--> statement-breakpoint
ALTER TABLE `merchants` ADD `recovery_hash` text;