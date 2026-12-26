ALTER TABLE profile ADD COLUMN skeleton_type TEXT NOT NULL DEFAULT 'wave';
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN shoulder_width INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN neck_length INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN leg_length INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN saved_avatar_front_blob_key TEXT;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN saved_avatar_right_blob_key TEXT;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN saved_avatar_back_blob_key TEXT;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN saved_avatar_left_blob_key TEXT;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN saved_avatar_at INTEGER;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN saved_hairstyle TEXT NOT NULL DEFAULT 'keep';
--> statement-breakpoint
ALTER TABLE renders ADD COLUMN base_avatar_saved_at INTEGER;
--> statement-breakpoint
ALTER TABLE items ADD COLUMN dimension_source_url TEXT NOT NULL DEFAULT '';
