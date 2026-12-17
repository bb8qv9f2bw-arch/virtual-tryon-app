ALTER TABLE profile ADD COLUMN base_id INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN avatar_settings_json TEXT NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE profile ADD COLUMN photo_revision INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE items ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE renders ADD COLUMN input_key TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE generation_jobs ADD COLUMN plan_json TEXT NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE generation_jobs ADD COLUMN draft_json TEXT NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE avatar_variations ADD COLUMN base_id INTEGER NOT NULL DEFAULT -1;
--> statement-breakpoint
UPDATE profile SET
  saved_skeleton_type = COALESCE(saved_skeleton_type, skeleton_type),
  saved_shoulder_width = COALESCE(saved_shoulder_width, shoulder_width),
  saved_neck_length = COALESCE(saved_neck_length, neck_length),
  saved_leg_length = COALESCE(saved_leg_length, leg_length),
  saved_hairstyle_custom = CASE WHEN saved_hairstyle = 'custom' AND saved_hairstyle_custom = '' THEN hairstyle_custom ELSE saved_hairstyle_custom END
WHERE saved_avatar_at IS NOT NULL;
--> statement-breakpoint
UPDATE generation_jobs SET status='failed', error='更新前の生成を停止しました。再度生成してください'
WHERE status IN ('pending','queued');
--> statement-breakpoint
CREATE UNIQUE INDEX generation_active_target ON generation_jobs
(kind, COALESCE(render_id,0), COALESCE(item_id,0), COALESCE(variation_id,0))
WHERE status IN ('pending','queued');
--> statement-breakpoint
CREATE UNIQUE INDEX generation_active_avatar ON generation_jobs ((1))
WHERE kind IN ('avatar','saved-avatar','variation') AND status IN ('pending','queued');
--> statement-breakpoint
UPDATE profile SET applied_variation_id=NULL WHERE applied_variation_id IS NOT NULL;
