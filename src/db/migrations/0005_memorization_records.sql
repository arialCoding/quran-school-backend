CREATE TABLE `memorization_records` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL,
	`teacher_id` integer,
	`group_id` integer NOT NULL,
	`record_type` text NOT NULL,
	`start_surah_number` integer NOT NULL,
	`end_surah_number` integer NOT NULL,
	`start_verse` integer NOT NULL,
	`end_verse` integer NOT NULL,
	`evaluation` integer,
	`notes` text,
	`session_date` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`teacher_id`) REFERENCES `teachers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "memorization_record_type_check" CHECK("memorization_records"."record_type" IN ('NEW', 'REVISION')),
	CONSTRAINT "memorization_surah_range_check" CHECK("memorization_records"."start_surah_number" BETWEEN 1 AND 114 AND "memorization_records"."end_surah_number" BETWEEN 1 AND 114 AND "memorization_records"."start_surah_number" <= "memorization_records"."end_surah_number"),
	CONSTRAINT "memorization_verse_range_check" CHECK("memorization_records"."start_verse" >= 1 AND "memorization_records"."end_verse" >= 1 AND ("memorization_records"."start_surah_number" <> "memorization_records"."end_surah_number" OR "memorization_records"."start_verse" <= "memorization_records"."end_verse")),
	CONSTRAINT "memorization_evaluation_check" CHECK("memorization_records"."evaluation" IS NULL OR ("memorization_records"."evaluation" BETWEEN 1 AND 5))
);
--> statement-breakpoint
CREATE INDEX `idx_memorization_student_date` ON `memorization_records` (`student_id`,`session_date`);--> statement-breakpoint
CREATE INDEX `idx_memorization_group_date` ON `memorization_records` (`group_id`,`session_date`);--> statement-breakpoint
CREATE INDEX `idx_memorization_teacher` ON `memorization_records` (`teacher_id`);