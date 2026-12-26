ALTER TABLE profile ADD COLUMN saved_hairstyle_custom text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN saved_skeleton_type text;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN saved_shoulder_width integer;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN saved_neck_length integer;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN saved_leg_length integer;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN applied_variation_id integer;
--> statement-breakpoint
CREATE TABLE avatar_variations (
  id integer PRIMARY KEY AUTOINCREMENT,
  settings_key text NOT NULL UNIQUE,
  hairstyle text NOT NULL DEFAULT 'keep',
  hairstyle_custom text NOT NULL DEFAULT '',
  skeleton_type text NOT NULL DEFAULT 'wave',
  shoulder_width integer NOT NULL DEFAULT 0,
  neck_length integer NOT NULL DEFAULT 0,
  leg_length integer NOT NULL DEFAULT 0,
  views_json text NOT NULL DEFAULT '{}',
  created_at integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE generation_jobs ADD COLUMN variation_id integer;
