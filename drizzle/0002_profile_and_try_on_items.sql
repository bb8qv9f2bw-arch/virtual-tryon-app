DROP TABLE entries;
--> statement-breakpoint
DROP TABLE entry_details;
--> statement-breakpoint
CREATE TABLE profile (
  id INTEGER PRIMARY KEY,
  photo_blob_key TEXT,
  height_cm REAL,
  weight_kg REAL,
  appearance_desc TEXT,
  avatar_blob_key TEXT,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL DEFAULT '',
  price_yen INTEGER,
  size_label TEXT NOT NULL DEFAULT '',
  memo TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'considering',
  favorite INTEGER NOT NULL DEFAULT 0,
  category TEXT NOT NULL DEFAULT 'other',
  source_blob_key TEXT NOT NULL,
  garment_desc TEXT NOT NULL DEFAULT '',
  result_blob_key TEXT,
  created_at INTEGER NOT NULL
);
