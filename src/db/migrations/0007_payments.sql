CREATE TABLE `payments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL,
	`amount_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`payment_date` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`notes` text,
	`recorded_by` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recorded_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "payments_amount_positive_check" CHECK("payments"."amount_minor" > 0),
	CONSTRAINT "payments_currency_format_check" CHECK(length("payments"."currency") = 3 AND "payments"."currency" GLOB '[A-Z][A-Z][A-Z]'),
	CONSTRAINT "payments_period_range_check" CHECK("payments"."period_start" <= "payments"."period_end")
);
--> statement-breakpoint
CREATE INDEX `idx_payments_student_date` ON `payments` (`student_id`,`payment_date`);--> statement-breakpoint
CREATE INDEX `idx_payments_payment_date` ON `payments` (`payment_date`);