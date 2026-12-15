CREATE TABLE `bookings` (
	`id` text PRIMARY KEY NOT NULL,
	`digest` text NOT NULL,
	`shop` text NOT NULL,
	`staff` text NOT NULL,
	`start` integer NOT NULL,
	`end` integer NOT NULL,
	`created` integer NOT NULL,
	`expires` integer NOT NULL,
	`mode` text NOT NULL,
	`status` text NOT NULL,
	`receipt` text NOT NULL,
	`payment` text,
	`changed` integer NOT NULL,
	`reason` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bookings_digest_unique` ON `bookings` (`digest`);--> statement-breakpoint
CREATE INDEX `agenda` ON `bookings` (`shop`,`start`);--> statement-breakpoint
CREATE INDEX `conflicts` ON `bookings` (`shop`,`staff`,`end`);--> statement-breakpoint
CREATE TABLE `limits` (
	`id` text PRIMARY KEY NOT NULL,
	`n` integer NOT NULL,
	`expiry` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `shops` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`profile` text NOT NULL,
	`revision` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shops_owner_unique` ON `shops` (`owner`);