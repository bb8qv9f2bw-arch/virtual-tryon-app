CREATE TABLE hairstyle_refs (
  id integer PRIMARY KEY AUTOINCREMENT,
  name text NOT NULL DEFAULT '',
  blob_key text NOT NULL,
  hair_desc text NOT NULL DEFAULT '',
  created_at integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN hairstyle_ref_id integer;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN hairstyle_ref_name text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN saved_hairstyle_ref_id integer;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN saved_hairstyle_ref_name text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE avatar_variations ADD COLUMN hairstyle_ref_id integer;
--> statement-breakpoint
ALTER TABLE avatar_variations ADD COLUMN hairstyle_ref_name text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE renders ADD COLUMN hairstyle_ref_id integer;
--> statement-breakpoint
ALTER TABLE renders ADD COLUMN hairstyle_ref_name text NOT NULL DEFAULT '';
