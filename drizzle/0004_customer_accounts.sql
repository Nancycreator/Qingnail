CREATE TABLE `customer_sessions` (
	`hash` text PRIMARY KEY NOT NULL,
	`customer` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `customer_expiry` ON `customer_sessions` (`expires`);--> statement-breakpoint
CREATE INDEX `customer_sessions_owner` ON `customer_sessions` (`customer`);--> statement-breakpoint
CREATE TABLE `customers` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`verifier` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `customers_email_unique` ON `customers` (`email`);--> statement-breakpoint
ALTER TABLE `bookings` ADD `customer` text;--> statement-breakpoint
CREATE INDEX `customer_orders` ON `bookings` (`customer`,`start`);