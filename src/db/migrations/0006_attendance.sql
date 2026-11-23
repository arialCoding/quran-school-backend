CREATE TABLE `sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`group_id` integer NOT NULL,
	`teacher_id` integer,
	`session_date` text NOT NULL,
	`start_time` text,
	`end_time` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`teacher_id`) REFERENCES `teachers`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "sessions_time_format_check" CHECK(("sessions"."start_time" IS NULL OR "sessions"."start_time" GLOB '[01][0-9]:[0-5][0-9]' OR "sessions"."start_time" GLOB '2[0-3]:[0-5][0-9]') AND ("sessions"."end_time" IS NULL OR "sessions"."end_time" GLOB '[01][0-9]:[0-5][0-9]' OR "sessions"."end_time" GLOB '2[0-3]:[0-5][0-9]')),
	CONSTRAINT "sessions_time_range_check" CHECK(("sessions"."start_time" IS NULL AND "sessions"."end_time" IS NULL) OR ("sessions"."start_time" IS NOT NULL AND "sessions"."end_time" IS NOT NULL AND "sessions"."start_time" < "sessions"."end_time"))
);
--> statement-breakpoint
CREATE INDEX `idx_sessions_group_date` ON `sessions` (`group_id`,`session_date`);--> statement-breakpoint
CREATE INDEX `idx_sessions_teacher` ON `sessions` (`teacher_id`);--> statement-breakpoint
CREATE TABLE `attendance_records` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`session_id` integer NOT NULL,
	`student_id` integer NOT NULL,
	`status` text NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "attendance_status_check" CHECK("attendance_records"."status" IN ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_attendance_session_student` ON `attendance_records` (`session_id`,`student_id`);--> statement-breakpoint
CREATE INDEX `idx_attendance_student` ON `attendance_records` (`student_id`);