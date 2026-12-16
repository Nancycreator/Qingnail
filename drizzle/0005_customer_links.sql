CREATE TABLE `customer_links` (
	`hash` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`purpose` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `customer_link_email` ON `customer_links` (`email`);--> statement-breakpoint
CREATE INDEX `customer_link_expiry` ON `customer_links` (`expires`);--> statement-breakpoint
ALTER TABLE `customers` ADD `verified_at` integer;