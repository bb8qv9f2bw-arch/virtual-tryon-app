ALTER TABLE profile ADD COLUMN hairstyle TEXT NOT NULL DEFAULT 'keep';
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN hairstyle_custom TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE renders ADD COLUMN hairstyle TEXT NOT NULL DEFAULT 'keep';
--> statement-breakpoint
CREATE TABLE generation_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  render_id INTEGER,
  item_id INTEGER,
  hairstyle TEXT NOT NULL DEFAULT 'keep',
  status TEXT NOT NULL DEFAULT 'pending',
  saved_angles_json TEXT NOT NULL DEFAULT '[]',
  task_id TEXT,
  error TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
