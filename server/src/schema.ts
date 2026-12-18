import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

// Singleton row (id = 1): the user's own profile for try-on generation.
export const profile = sqliteTable("profile", {
  id: integer("id").primaryKey(),
  photoBlobKey: text("photo_blob_key"),
  heightCm: real("height_cm"),
  weightKg: real("weight_kg"),
  // English appearance fragment derived from the photos by vision inference;
  // user-editable so they can nudge the likeness.
  appearanceDesc: text("appearance_desc"),
  // Turntable views of the base avatar (default black outfit).
  // avatarBlobKey is the front view (kept from the first version).
  avatarBlobKey: text("avatar_blob_key"),
  avatarRightBlobKey: text("avatar_right_blob_key"),
  avatarBackBlobKey: text("avatar_back_blob_key"),
  avatarLeftBlobKey: text("avatar_left_blob_key"),
  // Extra turntable views at 30-degree steps between the cardinal views
  // (12 directions total): JSON map of angle name -> blob key, e.g.
  // {"deg30": "...", "deg60": "..."}. Cardinal views keep their columns.
  avatarExtraViewsJson: text("avatar_extra_views_json").notNull().default("{}"),
  // Selected hairstyle for generation ('keep' = as in the reference photos).
  hairstyle: text("hairstyle").notNull().default("keep"),
  hairstyleCustom: text("hairstyle_custom").notNull().default(""),
  // Selected hairstyle reference photo (hairstyle = "photo"); the name is a
  // snapshot so labels survive renaming/deleting the reference.
  hairstyleRefId: integer("hairstyle_ref_id"),
  hairstyleRefName: text("hairstyle_ref_name").notNull().default(""),
  // Body-frame customization for avatar generation: skeleton type plus
  // shoulder width / neck length / leg length adjustments (-3..3, 0 = neutral).
  skeletonType: text("skeleton_type", { enum: ["wave", "straight", "natural"] })
    .notNull()
    .default("wave"),
  shoulderWidth: integer("shoulder_width").notNull().default(0),
  neckLength: integer("neck_length").notNull().default(0),
  legLength: integer("leg_length").notNull().default(0),
  // Locked "saved avatar" (black tee + black denim). Once saved, outfit and
  // try-on generation use these views as the base reference instead of
  // regenerating the face/body from photos. Keys may be shared with the
  // current avatar views; deletion paths must not remove referenced keys.
  savedAvatarFrontBlobKey: text("saved_avatar_front_blob_key"),
  savedAvatarRightBlobKey: text("saved_avatar_right_blob_key"),
  savedAvatarBackBlobKey: text("saved_avatar_back_blob_key"),
  savedAvatarLeftBlobKey: text("saved_avatar_left_blob_key"),
  savedAvatarExtraViewsJson: text("saved_avatar_extra_views_json")
    .notNull()
    .default("{}"),
  savedAvatarAt: integer("saved_avatar_at", { mode: "timestamp_ms" }),
  savedHairstyle: text("saved_hairstyle").notNull().default("keep"),
  savedHairstyleCustom: text("saved_hairstyle_custom").notNull().default(""),
  savedHairstyleRefId: integer("saved_hairstyle_ref_id"),
  savedHairstyleRefName: text("saved_hairstyle_ref_name").notNull().default(""),
  // Skeleton snapshot of the saved avatar (null on rows saved before this
  // existed; treated as the current profile settings).
  savedSkeletonType: text("saved_skeleton_type", { enum: ["wave", "straight", "natural"] }),
  savedShoulderWidth: integer("saved_shoulder_width"),
  savedNeckLength: integer("saved_neck_length"),
  savedLegLength: integer("saved_leg_length"),
  // A new photo-based avatar starts a distinct cache namespace.
  baseId: integer("base_id").notNull().default(0),
  avatarSettingsJson: text("avatar_settings_json").notNull().default("{}"),
  photoRevision: integer("photo_revision").notNull().default(0),
  // Confirmation intent only, committed when all angles are present.
  appliedVariationId: integer("applied_variation_id"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Multiple reference photos of the user; more angles = better face likeness.
export const profilePhotos = sqliteTable("profile_photos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  blobKey: text("blob_key").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One clothing item in the wardrobe. Category decides which dress-up slot
// (outer / tops / bottoms / shoes) it can be equipped into.
export const items = sqliteTable("items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().default(""),
  priceYen: integer("price_yen"),
  sizeLabel: text("size_label").notNull().default(""),
  memo: text("memo").notNull().default(""),
  status: text("status", { enum: ["considering", "bought", "passed"] })
    .notNull()
    .default("considering"),
  favorite: integer("favorite").notNull().default(0),
  category: text("category", {
    enum: [
      "tops", "bottoms", "outer", "shoes",
      "bag", "necklace", "cap", "eyewear",
      "onepiece", "accessory", "other",
    ],
  })
    .notNull()
    .default("other"),
  revision: integer("revision").notNull().default(0),
  sourceBlobKey: text("source_blob_key").notNull(),
  // English garment fragment derived from the screenshot; user-editable.
  garmentDesc: text("garment_desc").notNull().default(""),
  resultBlobKey: text("result_blob_key"),
  // Product identification + measurements, from the screenshot and/or a web
  // search when the screenshot alone does not carry enough information.
  brand: text("brand").notNull().default(""),
  dimensionsText: text("dimensions_text").notNull().default(""),
  fitNote: text("fit_note").notNull().default(""),
  searchQuery: text("search_query").notNull().default(""),
  sourcesJson: text("sources_json").notNull().default("[]"),
  // Primary source URL for the stored measurements (editable in item detail).
  dimensionSourceUrl: text("dimension_source_url").notNull().default(""),
  infoStatus: text("info_status", {
    enum: ["unknown", "from_screenshot", "found", "not_found", "manual"],
  })
    .notNull()
    .default("unknown"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Singleton row (id = 1): currently equipped item per slot (null = default).
export const outfitState = sqliteTable("outfit_state", {
  id: integer("id").primaryKey(),
  outerId: integer("outer_id"),
  topsId: integer("tops_id"),
  bottomsId: integer("bottoms_id"),
  shoesId: integer("shoes_id"),
  // Accessory slots; null = none (no default item, unlike clothing).
  bagId: integer("bag_id"),
  necklaceId: integer("necklace_id"),
  capId: integer("cap_id"),
  eyewearId: integer("eyewear_id"),
});

// One generated outfit: the equipped combination plus its 4 turntable views.
export const renders = sqliteTable("renders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  outerId: integer("outer_id"),
  topsId: integer("tops_id"),
  bottomsId: integer("bottoms_id"),
  shoesId: integer("shoes_id"),
  bagId: integer("bag_id"),
  necklaceId: integer("necklace_id"),
  capId: integer("cap_id"),
  eyewearId: integer("eyewear_id"),
  frontBlobKey: text("front_blob_key"),
  rightBlobKey: text("right_blob_key"),
  backBlobKey: text("back_blob_key"),
  leftBlobKey: text("left_blob_key"),
  // Extra 30-degree-step views (see profile.avatarExtraViewsJson).
  extraViewsJson: text("extra_views_json").notNull().default("{}"),
  // Hairstyle this outfit was generated with, so changing hairstyle
  // correctly marks existing renders as a different combination.
  hairstyle: text("hairstyle").notNull().default("keep"),
  hairstyleRefId: integer("hairstyle_ref_id"),
  hairstyleRefName: text("hairstyle_ref_name").notNull().default(""),
  // savedAvatarAt of the locked avatar this render was generated from
  // (null = generated from reference photos). Re-saving the avatar makes
  // older renders a different combination.
  inputKey: text("input_key").notNull().default(""),
  baseAvatarSavedAt: integer("base_avatar_saved_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One asynchronous reference-photo generation job. Generation runs in a
// spawned agent task (identity-reference image generation) and saves each
// view back through the saveGeneratedView action.
export const generationJobs = sqliteTable("generation_jobs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // "saved-avatar" fills the locked avatar's missing turntable directions
  // from its existing views without remaking them.
  kind: text("kind", { enum: ["avatar", "saved-avatar", "render", "tryon", "variation"] }).notNull(),
  variationId: integer("variation_id"),
  renderId: integer("render_id"),
  itemId: integer("item_id"),
  hairstyle: text("hairstyle").notNull().default("keep"),
  // "queued" outfit jobs wait for the saved-avatar direction fill to finish
  // so every outfit angle can use the same-angle saved avatar as its base.
  status: text("status", { enum: ["pending", "queued", "done", "failed"] })
    .notNull()
    .default("pending"),
  // JSON array of angles saved so far, e.g. ["front","deg30"].
  savedAnglesJson: text("saved_angles_json").notNull().default("[]"),
  // How many angles this job must save to be done (12 for a full turntable,
  // fewer for a fill of only the missing directions, 1 for try-on).
  expectedCount: integer("expected_count").notNull().default(4),
  planJson: text("plan_json").notNull().default("{}"),
  draftJson: text("draft_json").notNull().default("{}"),
  taskId: text("task_id"),
  error: text("error").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Cached face-lock variation: the saved avatar transformed to one
// hairstyle/skeleton combination. Switching back to a cached combination
// needs no generation. views_json maps angle -> blob key (all 12 angles).
export const avatarVariations = sqliteTable("avatar_variations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  baseId: integer("base_id").notNull().default(-1),
  settingsKey: text("settings_key").notNull().unique(),
  hairstyle: text("hairstyle").notNull().default("keep"),
  hairstyleCustom: text("hairstyle_custom").notNull().default(""),
  // Selected hairstyle reference photo (hairstyle = "photo"); the name is a
  // snapshot so labels survive renaming/deleting the reference.
  hairstyleRefId: integer("hairstyle_ref_id"),
  hairstyleRefName: text("hairstyle_ref_name").notNull().default(""),
  skeletonType: text("skeleton_type", { enum: ["wave", "straight", "natural"] })
    .notNull()
    .default("wave"),
  shoulderWidth: integer("shoulder_width").notNull().default(0),
  neckLength: integer("neck_length").notNull().default(0),
  legLength: integer("leg_length").notNull().default(0),
  viewsJson: text("views_json").notNull().default("{}"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// A saved hairstyle reference photo (celebrity/model/etc. the user uploaded).
// Only the hairstyle is extracted/applied; the person's face is never used.
export const hairstyleRefs = sqliteTable("hairstyle_refs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().default(""),
  blobKey: text("blob_key").notNull(),
  // English hairstyle-only description extracted from the photo.
  hairDesc: text("hair_desc").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
