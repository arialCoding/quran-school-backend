CREATE TABLE `groups` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`min_age` integer NOT NULL,
	`max_age` integer NOT NULL,
	`max_capacity` integer DEFAULT 30 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "groups_capacity_check" CHECK("groups"."max_capacity" > 0),
	CONSTRAINT "groups_age_check" CHECK("groups"."min_age" >= 0 AND "groups"."min_age" <= "groups"."max_age")
);
--> statement-breakpoint
CREATE TABLE `teacher_groups` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`teacher_id` integer NOT NULL,
	`group_id` integer NOT NULL,
	`assigned_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`teacher_id`) REFERENCES `teachers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_teacher_groups_teacher` ON `teacher_groups` (`teacher_id`);--> statement-breakpoint
CREATE INDEX `idx_teacher_groups_group` ON `teacher_groups` (`group_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_teacher_groups` ON `teacher_groups` (`teacher_id`,`group_id`);