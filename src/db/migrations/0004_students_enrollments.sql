CREATE TABLE `students` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`first_name` text NOT NULL,
	`last_name` text NOT NULL,
	`date_of_birth` text NOT NULL,
	`guardian_phone` text,
	`school_level` text,
	`initial_memorization` text,
	`is_archived` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_students_name` ON `students` (`last_name`,`first_name`);--> statement-breakpoint
CREATE TABLE `enrollments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL,
	`group_id` integer NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "enrollments_status_check" CHECK("enrollments"."status" IN ('ACTIVE', 'COMPLETED')),
	CONSTRAINT "enrollments_dates_check" CHECK(("enrollments"."status" = 'ACTIVE' AND "enrollments"."end_date" IS NULL) OR ("enrollments"."status" = 'COMPLETED' AND "enrollments"."end_date" IS NOT NULL AND "enrollments"."end_date" >= "enrollments"."start_date"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_enrollments_one_active` ON `enrollments` (`student_id`) WHERE status = 'ACTIVE';--> statement-breakpoint
CREATE INDEX `idx_enrollments_student` ON `enrollments` (`student_id`);--> statement-breakpoint
CREATE INDEX `idx_enrollments_group` ON `enrollments` (`group_id`);