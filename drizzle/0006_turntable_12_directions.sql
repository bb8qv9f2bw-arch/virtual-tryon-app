ALTER TABLE profile ADD COLUMN avatar_extra_views_json TEXT NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN saved_avatar_extra_views_json TEXT NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE renders ADD COLUMN extra_views_json TEXT NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE generation_jobs ADD COLUMN expected_count INTEGER NOT NULL DEFAULT 4;
