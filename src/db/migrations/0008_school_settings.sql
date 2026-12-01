CREATE TABLE `school_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`director_name` text,
	`phone` text,
	`address` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "school_settings_single_row" CHECK("school_settings"."id" = 1)
);
