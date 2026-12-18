ALTER TABLE profile ADD COLUMN avatar_right_blob_key TEXT;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN avatar_back_blob_key TEXT;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN avatar_left_blob_key TEXT;
--> statement-breakpoint
CREATE TABLE profile_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  blob_key TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO profile_photos (blob_key, created_at)
SELECT photo_blob_key, updated_at FROM profile WHERE photo_blob_key IS NOT NULL;
--> statement-breakpoint
ALTER TABLE items ADD COLUMN brand TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE items ADD COLUMN dimensions_text TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE items ADD COLUMN fit_note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE items ADD COLUMN search_query TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE items ADD COLUMN sources_json TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE items ADD COLUMN info_status TEXT NOT NULL DEFAULT 'unknown';
--> statement-breakpoint
CREATE TABLE outfit_state (
  id INTEGER PRIMARY KEY,
  outer_id INTEGER,
  tops_id INTEGER,
  bottoms_id INTEGER,
  shoes_id INTEGER
);
--> statement-breakpoint
CREATE TABLE renders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  outer_id INTEGER,
  tops_id INTEGER,
  bottoms_id INTEGER,
  shoes_id INTEGER,
  front_blob_key TEXT,
  right_blob_key TEXT,
  back_blob_key TEXT,
  left_blob_key TEXT,
  created_at INTEGER NOT NULL
);
