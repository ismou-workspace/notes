CREATE TABLE `app_keys` (
	`kid` text PRIMARY KEY NOT NULL,
	`private_jwk` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `app_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`account_email` text NOT NULL,
	`account_name` text NOT NULL,
	`account_avatar` text NOT NULL,
	`account_locale` text DEFAULT 'en' NOT NULL,
	`compact_rows` integer DEFAULT false NOT NULL,
	`reduced_motion` integer DEFAULT false NOT NULL,
	`notification_level` text DEFAULT 'important' NOT NULL,
	`administrator` integer DEFAULT false NOT NULL,
	`permissions` text NOT NULL,
	`id_token` text NOT NULL,
	`sid` text NOT NULL,
	`access_token` text NOT NULL,
	`refresh_token` text,
	`access_token_expires_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `app_sessions_expires_at_index` ON `app_sessions` (`expires_at`);--> statement-breakpoint
CREATE INDEX `app_sessions_sid_index` ON `app_sessions` (`sid`);--> statement-breakpoint
CREATE TABLE `app_sign_in_attempts` (
	`state` text PRIMARY KEY NOT NULL,
	`code_verifier` text NOT NULL,
	`return_path` text NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `labels` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`name` text NOT NULL,
	`color` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `labels_account_id_index` ON `labels` (`account_id`);--> statement-breakpoint
CREATE TABLE `note_images` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`note_id` text NOT NULL,
	`file_id` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`size` integer NOT NULL,
	`created_at` integer NOT NULL,
	`orphaned_at` integer,
	FOREIGN KEY (`note_id`) REFERENCES `notes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `note_images_note_index` ON `note_images` (`note_id`);--> statement-breakpoint
CREATE INDEX `note_images_orphaned_at_index` ON `note_images` (`orphaned_at`);--> statement-breakpoint
CREATE TABLE `note_place_labels` (
	`label_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`note_id` text NOT NULL,
	PRIMARY KEY(`label_id`, `owner_id`, `note_id`),
	FOREIGN KEY (`label_id`) REFERENCES `labels`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `note_place_labels_note_index` ON `note_place_labels` (`owner_id`,`note_id`);--> statement-breakpoint
CREATE TABLE `note_places` (
	`account_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`note_id` text NOT NULL,
	`pinned` integer DEFAULT false NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`account_id`, `owner_id`, `note_id`)
);
--> statement-breakpoint
CREATE INDEX `note_places_note_index` ON `note_places` (`owner_id`,`note_id`);--> statement-breakpoint
CREATE TABLE `note_preferences` (
	`account_id` text PRIMARY KEY NOT NULL,
	`new_note_kind` text DEFAULT 'page' NOT NULL,
	`offline` integer DEFAULT true NOT NULL,
	`spellcheck` integer DEFAULT true NOT NULL,
	`layout` text DEFAULT 'grid' NOT NULL,
	`sort` text DEFAULT 'recent' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `note_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`note_id` text NOT NULL,
	`content` text NOT NULL,
	`title` text NOT NULL,
	`words` integer NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`sealed` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`note_id`) REFERENCES `notes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `note_versions_note_index` ON `note_versions` (`note_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `notes` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`kind` text DEFAULT 'page' NOT NULL,
	`state` blob NOT NULL,
	`content` text NOT NULL,
	`title` text NOT NULL,
	`excerpt` text NOT NULL,
	`preview` text NOT NULL,
	`items` text DEFAULT '[]' NOT NULL,
	`search_text` text NOT NULL,
	`search_version` integer DEFAULT 0 NOT NULL,
	`color` text,
	`image_id` text,
	`image_width` integer,
	`image_height` integer,
	`cover_image_id` text,
	`words` integer NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`tasks_total` integer NOT NULL,
	`tasks_done` integer NOT NULL,
	`size` integer NOT NULL,
	`trashed_at` integer,
	`created_by_account_id` text NOT NULL,
	`created_by_app_id` text NOT NULL,
	`updated_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `notes_owner_id_index` ON `notes` (`owner_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `notes_trashed_at_index` ON `notes` (`trashed_at`);