CREATE TABLE `calendar_events` (
	`booking` text PRIMARY KEY NOT NULL,
	`shop` text NOT NULL,
	`event` text NOT NULL,
	`synced_start` integer,
	`synced_end` integer,
	`lease` integer DEFAULT 0 NOT NULL,
	`retry` integer DEFAULT 0 NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `calendar_events_event_unique` ON `calendar_events` (`event`);--> statement-breakpoint
CREATE INDEX `calendar_retry` ON `calendar_events` (`shop`,`retry`);--> statement-breakpoint
CREATE TABLE `calendar_links` (
	`shop` text PRIMARY KEY NOT NULL,
	`calendar` text DEFAULT 'primary' NOT NULL,
	`subject` text,
	`token` text,
	`status` text DEFAULT 'disconnected' NOT NULL,
	`state` text,
	`session` text,
	`expires` integer
);
