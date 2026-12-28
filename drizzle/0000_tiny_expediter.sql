CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`proof` text NOT NULL,
	`salt` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `attachments` (
	`object_key` text PRIMARY KEY NOT NULL,
	`invoice` text NOT NULL,
	`kind` text NOT NULL,
	`filename` text NOT NULL,
	`bytes` integer NOT NULL,
	`digest` text NOT NULL,
	FOREIGN KEY (`invoice`) REFERENCES `invoices`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attachments_digest_unique` ON `attachments` (`digest`);--> statement-breakpoint
CREATE UNIQUE INDEX `unique_format` ON `attachments` (`invoice`,`kind`);--> statement-breakpoint
CREATE TABLE `invites` (
	`uid` text PRIMARY KEY NOT NULL,
	`hash` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` text PRIMARY KEY NOT NULL,
	`issued` text NOT NULL,
	`description` text NOT NULL,
	`favorite` integer DEFAULT 0 NOT NULL,
	`deleted` integer,
	`created` integer NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `by_issue` ON `invoices` (`issued`,`created`);--> statement-breakpoint
CREATE TABLE `limits` (
	`k` text PRIMARY KEY NOT NULL,
	`hits` integer NOT NULL,
	`until` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `state` (
	`id` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tickets` (
	`token` text PRIMARY KEY NOT NULL,
	`uid` text NOT NULL,
	`revision` integer NOT NULL,
	`active` integer NOT NULL,
	`expires` integer NOT NULL
);
