import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

const imageArg = z.object({
  dataBase64: z.string().min(1).max(12_000_000),
  mimeType: z.string(),
});

const categoryEnum = z.enum([
  "tops",
  "bottoms",
  "outer",
  "shoes",
  "onepiece",
  "accessory",
  "other",
]);
const slotEnum = z.enum(["outer", "tops", "bottoms", "shoes"]);
// 12-direction turntable at 30-degree steps. The cardinal views keep their
// original names/columns; the in-between views are deg30…deg330 and live in
// JSON maps on profile/renders.
const angleEnum = z.enum([
  "front", "deg30", "deg60", "right", "deg120", "deg150",
  "back", "deg210", "deg240", "left", "deg300", "deg330",
]);
type Slot = z.infer<typeof slotEnum>;
type Angle = z.infer<typeof angleEnum>;
type CardinalAngle = "front" | "right" | "back" | "left";
type ExtraAngle = Exclude<Angle, CardinalAngle>;

const ALL_ANGLES: Angle[] = [
  "front", "deg30", "deg60", "right", "deg120", "deg150",
  "back", "deg210", "deg240", "left", "deg300", "deg330",
];
const ANGLE_DEG: Record<Angle, number> = {
  front: 0, deg30: 30, deg60: 60, right: 90, deg120: 120, deg150: 150,
  back: 180, deg210: 210, deg240: 240, left: 270, deg300: 300, deg330: 330,
};
const ANGLE_LABEL: Record<Angle, string> = {
  front: "正面", deg30: "右斜め前（30°）", deg60: "右側面寄り（60°）",
  right: "右側面", deg120: "右斜め後ろ（120°）", deg150: "背面・右寄り（150°）",
  back: "背面", deg210: "背面・左寄り（210°）", deg240: "左斜め後ろ（240°）",
  left: "左側面", deg300: "左側面寄り（300°）", deg330: "左斜め前（330°）",
};

function isCardinal(angle: Angle): angle is CardinalAngle {
  return angle === "front" || angle === "right" || angle === "back" || angle === "left";
}

const viewsOut = z.object({
  front: z.string().nullable(),
  deg30: z.string().nullable(),
  deg60: z.string().nullable(),
  right: z.string().nullable(),
  deg120: z.string().nullable(),
  deg150: z.string().nullable(),
  back: z.string().nullable(),
  deg210: z.string().nullable(),
  deg240: z.string().nullable(),
  left: z.string().nullable(),
  deg300: z.string().nullable(),
  deg330: z.string().nullable(),
});

const selectionOut = z.object({
  outerId: z.number().nullable(),
  topsId: z.number().nullable(),
  bottomsId: z.number().nullable(),
  shoesId: z.number().nullable(),
});

const hairstyleEnum = z.enum([
  "keep",
  "center-part",
  "mash",
  "short",
  "up-bang",
  "two-block",
  "wolf",
  "perm",
  "long",
  "buzz",
  "custom",
]);
type Hairstyle = z.infer<typeof hairstyleEnum>;

// English prompt fragment per hairstyle choice. "keep" preserves the
// hairstyle visible in the reference photos.
const HAIRSTYLE_TEXT: Record<Hairstyle, string> = {
  keep: "keep the exact same hairstyle, hair length, parting and hair color as in the reference photos",
  "center-part":
    "change the hairstyle to a center-part style: medium-length hair parted in the middle, curtains of hair falling to both sides of the forehead, natural black hair, tidy Japanese men's salon finish",
  mash:
    "change the hairstyle to a mash cut: rounded mushroom-shaped silhouette, heavy straight fringe covering the forehead down to the eyebrows, sides and back neatly tapered, natural black hair",
  short:
    "change the hairstyle to a short cropped cut: short textured hair on top, clean tapered sides, fringe slightly above the eyebrows, natural black hair",
  "up-bang":
    "change the hairstyle to an up-bang style: fringe swept upward exposing the forehead, volume on top, tapered sides, natural black hair",
  "two-block":
    "change the hairstyle to a two-block cut: longer textured hair on top falling naturally, sides and back cut short with a clean undercut line, natural black hair",
  wolf:
    "change the hairstyle to a wolf cut: layered shaggy hair, longer at the back reaching the nape, wispy fringe, natural black hair",
  perm:
    "change the hairstyle to a soft wavy perm: medium-length hair with loose natural waves and volume, fringe falling over the forehead, natural black hair",
  long:
    "change the hairstyle to longer hair: hair grown out to jaw length, parted naturally, tucked behind the ears, natural black hair",
  buzz:
    "change the hairstyle to a buzz cut: very short uniform cropped hair all over, clean hairline, natural black hair",
  custom: "",
};

const skeletonEnum = z.enum(["wave", "straight", "natural"]);
type SkeletonType = z.infer<typeof skeletonEnum>;

// English body-frame wording per Japanese skeleton type (骨格タイプ).
const SKELETON_TEXT: Record<SkeletonType, string> = {
  wave:
    "wave-type body frame: delicate, soft and slender frame with narrow sloping shoulders, a relatively long neck, a low waist position and light, fine bones; the body looks soft rather than muscular",
  straight:
    "straight-type body frame: firm, three-dimensional frame with some thickness through the chest and torso, a relatively short neck, a high waist position and a solid, athletic presence",
  natural:
    "natural-type body frame: prominent bone structure with a broad frame, visible collarbones and joints, wide shoulders and long limbs; the skeleton itself gives the body its presence",
};

function adjustmentWord(value: number, low: string, high: string): string {
  if (value <= -3) return `very ${low}`;
  if (value === -2) return `noticeably ${low}`;
  if (value === -1) return `slightly ${low}`;
  if (value === 1) return `slightly ${high}`;
  if (value === 2) return `noticeably ${high}`;
  if (value >= 3) return `very ${high}`;
  return "";
}

function skeletonFragment(profile: ProfileRow): string {
  const parsed = skeletonEnum.safeParse(profile.skeletonType);
  const parts = [SKELETON_TEXT[parsed.success ? parsed.data : "wave"]];
  const shoulder = adjustmentWord(profile.shoulderWidth, "narrow shoulders", "broad shoulders");
  if (shoulder) parts.push(shoulder);
  const neck = adjustmentWord(profile.neckLength, "short neck", "long neck");
  if (neck) parts.push(neck);
  const legs = adjustmentWord(profile.legLength, "short legs relative to the torso", "long legs relative to the torso");
  if (legs) parts.push(legs);
  return parts.join(", ");
}

function hairstyleFragment(hairstyle: string, custom: string): string {
  if (hairstyle === "custom") {
    const text = custom.trim();
    return text
      ? `change the hairstyle as follows, keeping the same face identity: ${text}`
      : HAIRSTYLE_TEXT.keep;
  }
  const parsed = hairstyleEnum.safeParse(hairstyle);
  return HAIRSTYLE_TEXT[parsed.success ? parsed.data : "keep"];
}

const profileOut = z.object({
  photoUrl: z.string().nullable(),
  photos: z.array(z.object({ id: z.number(), url: z.string() })),
  heightCm: z.number().nullable(),
  weightKg: z.number().nullable(),
  appearanceDesc: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  avatarViews: viewsOut,
  hairstyle: z.string(),
  hairstyleCustom: z.string(),
  skeletonType: skeletonEnum,
  shoulderWidth: z.number(),
  neckLength: z.number(),
  legLength: z.number(),
  savedAvatarViews: viewsOut,
  savedAvatarAt: z.string().nullable(),
  savedHairstyle: z.string(),
  savedHairstyleCustom: z.string(),
  savedSkeletonType: skeletonEnum,
  savedShoulderWidth: z.number(),
  savedNeckLength: z.number(),
  savedLegLength: z.number(),
  appliedVariationId: z.number().nullable(),
});

const jobOut = z.object({
  id: z.number(),
  kind: z.enum(["avatar", "saved-avatar", "render", "tryon", "variation"]),
  variationId: z.number().nullable(),
  renderId: z.number().nullable(),
  itemId: z.number().nullable(),
  hairstyle: z.string(),
  status: z.enum(["pending", "queued", "done", "failed"]),
  savedAngles: z.array(angleEnum),
  expectedCount: z.number(),
  error: z.string(),
  createdAt: z.string(),
});

const variationOut = z.object({
  id: z.number(),
  hairstyle: z.string(),
  hairstyleCustom: z.string(),
  skeletonType: skeletonEnum,
  shoulderWidth: z.number(),
  neckLength: z.number(),
  legLength: z.number(),
  views: viewsOut,
  complete: z.boolean(),
  createdAt: z.string(),
});

const itemOut = z.object({
  id: z.number(),
  name: z.string(),
  priceYen: z.number().nullable(),
  sizeLabel: z.string(),
  memo: z.string(),
  status: z.enum(["considering", "bought", "passed"]),
  favorite: z.boolean(),
  category: categoryEnum,
  sourceUrl: z.string(),
  garmentDesc: z.string(),
  resultUrl: z.string().nullable(),
  brand: z.string(),
  dimensionsText: z.string(),
  fitNote: z.string(),
  searchQuery: z.string(),
  sources: z.array(z.object({ title: z.string(), url: z.string() })),
  dimensionSourceUrl: z.string(),
  infoStatus: z.enum(["unknown", "from_screenshot", "found", "not_found", "manual"]),
  createdAt: z.string(),
});

const renderOut = z.object({
  id: z.number(),
  outerId: z.number().nullable(),
  topsId: z.number().nullable(),
  bottomsId: z.number().nullable(),
  shoesId: z.number().nullable(),
  views: viewsOut,
  hairstyle: z.string(),
  baseAvatarSavedAt: z.string().nullable(),
  createdAt: z.string(),
});

type ProfileRow = typeof schema.profile.$inferSelect;
type ItemRow = typeof schema.items.$inferSelect;
type RenderRow = typeof schema.renders.$inferSelect;
type VariationRow = typeof schema.avatarVariations.$inferSelect;
type Selection = z.infer<typeof selectionOut>;

async function blobUrl(ctx: Ctx, key: string | null): Promise<string | null> {
  if (!key) return null;
  return ctx.blobs.getUrl(key);
}

function parseSources(json: string): { title: string; url: string }[] {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is { title: string; url: string } =>
        typeof s === "object" && s !== null &&
        typeof (s as { title?: unknown }).title === "string" &&
        typeof (s as { url?: unknown }).url === "string",
    );
  } catch {
    return [];
  }
}

// Extra (non-cardinal) turntable views stored as a JSON angle -> blob key map.
function parseExtraViews(json: string): Partial<Record<ExtraAngle, string>> {
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== "object" || parsed === null) return {};
    const out: Partial<Record<ExtraAngle, string>> = {};
    for (const angle of ALL_ANGLES) {
      if (isCardinal(angle)) continue;
      const value = (parsed as Record<string, unknown>)[angle];
      if (typeof value === "string" && value) out[angle] = value;
    }
    return out;
  } catch {
    return {};
  }
}

type ViewKeys = Record<Angle, string | null>;

function viewKeys(
  cardinal: Record<CardinalAngle, string | null>,
  extraJson: string,
): ViewKeys {
  const extra = parseExtraViews(extraJson);
  const keys = {} as ViewKeys;
  for (const angle of ALL_ANGLES) {
    keys[angle] = isCardinal(angle) ? cardinal[angle] : (extra[angle] ?? null);
  }
  return keys;
}

function avatarViewKeys(row: ProfileRow): ViewKeys {
  return viewKeys(
    {
      front: row.avatarBlobKey,
      right: row.avatarRightBlobKey,
      back: row.avatarBackBlobKey,
      left: row.avatarLeftBlobKey,
    },
    row.avatarExtraViewsJson,
  );
}

function savedAvatarViewKeys(row: ProfileRow): ViewKeys {
  return viewKeys(
    {
      front: row.savedAvatarFrontBlobKey,
      right: row.savedAvatarRightBlobKey,
      back: row.savedAvatarBackBlobKey,
      left: row.savedAvatarLeftBlobKey,
    },
    row.savedAvatarExtraViewsJson,
  );
}

function renderViewKeys(row: RenderRow): ViewKeys {
  return viewKeys(
    {
      front: row.frontBlobKey,
      right: row.rightBlobKey,
      back: row.backBlobKey,
      left: row.leftBlobKey,
    },
    row.extraViewsJson,
  );
}

function missingAngles(keys: ViewKeys): Angle[] {
  return ALL_ANGLES.filter((angle) => !keys[angle]);
}

async function viewsToOut(ctx: Ctx, keys: ViewKeys) {
  const entries = await Promise.all(
    ALL_ANGLES.map(async (angle) => [angle, await blobUrl(ctx, keys[angle])] as const),
  );
  return Object.fromEntries(entries) as Record<Angle, string | null>;
}

async function profileToOut(ctx: Ctx, row: ProfileRow | undefined) {
  if (!row) return null;
  const db = ctx.db<typeof schema>();
  const photos = await db
    .select()
    .from(schema.profilePhotos)
    .orderBy(asc(schema.profilePhotos.id));
  return {
    photoUrl: await blobUrl(ctx, row.photoBlobKey),
    photos: await Promise.all(
      photos.map(async (p) => ({ id: p.id, url: (await blobUrl(ctx, p.blobKey)) ?? "" })),
    ),
    heightCm: row.heightCm,
    weightKg: row.weightKg,
    appearanceDesc: row.appearanceDesc,
    avatarUrl: await blobUrl(ctx, row.avatarBlobKey),
    avatarViews: await viewsToOut(ctx, avatarViewKeys(row)),
    hairstyle: row.hairstyle,
    hairstyleCustom: row.hairstyleCustom,
    skeletonType: skeletonEnum.safeParse(row.skeletonType).success
      ? (row.skeletonType as SkeletonType)
      : "wave",
    shoulderWidth: row.shoulderWidth,
    neckLength: row.neckLength,
    legLength: row.legLength,
    savedAvatarViews: await viewsToOut(ctx, savedAvatarViewKeys(row)),
    savedAvatarAt: row.savedAvatarAt?.toISOString() ?? null,
    savedHairstyle: row.savedHairstyle,
    savedHairstyleCustom: row.savedHairstyleCustom,
    // Rows saved before the skeleton snapshot existed fall back to the
    // current profile settings (what the saved avatar was made with).
    savedSkeletonType: skeletonEnum.safeParse(row.savedSkeletonType).success
      ? (row.savedSkeletonType as SkeletonType)
      : skeletonEnum.safeParse(row.skeletonType).success
        ? (row.skeletonType as SkeletonType)
        : "wave",
    savedShoulderWidth: row.savedShoulderWidth ?? row.shoulderWidth,
    savedNeckLength: row.savedNeckLength ?? row.neckLength,
    savedLegLength: row.savedLegLength ?? row.legLength,
    appliedVariationId: row.appliedVariationId,
  };
}

const SAVED_AVATAR_COLUMN = {
  front: "savedAvatarFrontBlobKey",
  right: "savedAvatarRightBlobKey",
  back: "savedAvatarBackBlobKey",
  left: "savedAvatarLeftBlobKey",
} as const satisfies Record<CardinalAngle, keyof ProfileRow>;

function hasSavedAvatar(profile: ProfileRow): boolean {
  return Boolean(
    profile.savedAvatarFrontBlobKey ||
      profile.savedAvatarRightBlobKey ||
      profile.savedAvatarBackBlobKey ||
      profile.savedAvatarLeftBlobKey,
  );
}

// Hairstyle that outfit generation must match: the locked avatar's when one
// is saved, otherwise the currently selected hairstyle.
function effectiveHairstyle(profile: ProfileRow): string {
  return hasSavedAvatar(profile) ? profile.savedHairstyle : profile.hairstyle;
}

type JobRow = typeof schema.generationJobs.$inferSelect;

function jobToOut(row: JobRow) {
  let savedAngles: Angle[] = [];
  try {
    const parsed: unknown = JSON.parse(row.savedAnglesJson);
    if (Array.isArray(parsed)) {
      savedAngles = parsed.filter((a): a is Angle =>
        ALL_ANGLES.includes(a as Angle),
      );
    }
  } catch {
    savedAngles = [];
  }
  return {
    id: row.id,
    kind: row.kind,
    variationId: row.variationId,
    renderId: row.renderId,
    itemId: row.itemId,
    hairstyle: row.hairstyle,
    status: row.status,
    savedAngles,
    expectedCount: row.expectedCount,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
  };
}

async function itemToOut(ctx: Ctx, row: ItemRow) {
  return {
    id: row.id,
    name: row.name,
    priceYen: row.priceYen,
    sizeLabel: row.sizeLabel,
    memo: row.memo,
    status: row.status,
    favorite: row.favorite === 1,
    category: row.category,
    sourceUrl: (await blobUrl(ctx, row.sourceBlobKey)) ?? "",
    garmentDesc: row.garmentDesc,
    resultUrl: await blobUrl(ctx, row.resultBlobKey),
    brand: row.brand,
    dimensionsText: row.dimensionsText,
    fitNote: row.fitNote,
    searchQuery: row.searchQuery,
    sources: parseSources(row.sourcesJson),
    dimensionSourceUrl: row.dimensionSourceUrl,
    infoStatus: row.infoStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

async function renderToOut(ctx: Ctx, row: RenderRow) {
  return {
    id: row.id,
    outerId: row.outerId,
    topsId: row.topsId,
    bottomsId: row.bottomsId,
    shoesId: row.shoesId,
    views: await viewsToOut(ctx, renderViewKeys(row)),
    hairstyle: row.hairstyle,
    baseAvatarSavedAt: row.baseAvatarSavedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

async function loadProfile(ctx: Ctx): Promise<ProfileRow | undefined> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
  return rows[0];
}

async function loadItem(ctx: Ctx, id: number): Promise<ItemRow | undefined> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.items).where(eq(schema.items.id, id));
  return rows[0];
}

function checkImageMime(mimeType: string): "image/jpeg" | "image/png" {
  if (mimeType === "image/jpeg" || mimeType === "image/png") return mimeType;
  throw new Error("JPEGかPNGの画像を選んでね");
}

async function storeImage(
  ctx: Ctx,
  prefix: string,
  image: { dataBase64: string; mimeType: string },
): Promise<string> {
  const mime = checkImageMime(image.mimeType);
  const ext = mime === "image/png" ? "png" : "jpg";
  const key = `${prefix}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
  await ctx.blobs.put(key, Buffer.from(image.dataBase64, "base64"), {
    contentType: mime,
  });
  return key;
}

// Body-build wording for the image prompt, derived from height/weight.
function buildWords(heightCm: number | null, weightKg: number | null): string {
  if (!heightCm || !weightKg) return "average build";
  const bmi = weightKg / (heightCm / 100) ** 2;
  const heightWord =
    heightCm >= 180 ? "tall" : heightCm >= 172 ? "medium-tall" : heightCm >= 163 ? "average height" : "shorter";
  const buildWord =
    bmi < 17.5
      ? "very slim, slender build with narrow shoulders and thin arms and legs"
      : bmi < 19.5
        ? "slim, slender build with narrow shoulders"
        : bmi < 22
          ? "lean, average build"
          : bmi < 25
            ? "average build with some muscle"
            : bmi < 28
              ? "sturdy, broad build"
              : "large, heavy build";
  return `${heightWord} (${Math.round(heightCm)}cm tall), ${buildWord}`;
}

function personFragment(profile: ProfileRow): string {
  const descText = profile.appearanceDesc?.trim();
  if (!descText) {
    throw new Error("先に自分の写真を登録して、アバターの特徴を作ってね");
  }
  return `${descText}, ${buildWords(profile.heightCm, profile.weightKg)}, ${skeletonFragment(profile)}`;
}

// Default outfit for slots the user has not picked anything for.
const DEFAULT_SLOT_TEXT: Record<Slot, string> = {
  outer: "",
  tops: "a plain black crew-neck t-shirt with a regular fit",
  bottoms: "plain black straight-leg denim jeans with a regular fit",
  shoes: "plain black low-top sneakers",
};

function itemFragment(item: ItemRow): string {
  const parts = [item.garmentDesc.trim()];
  if (item.sizeLabel.trim()) parts.push(`size ${item.sizeLabel.trim()}`);
  // The full stored measurements AND the fit note both go into the prompt:
  // dimensionsText carries every number (waist, length, inseam, hem width…),
  // fitNote carries the English interpretation of where things fall.
  if (item.dimensionsText.trim()) {
    parts.push(
      `actual garment measurements (full size-chart values, reproduce these proportions exactly): ${item.dimensionsText.trim()}`,
    );
  }
  if (item.fitNote.trim()) {
    parts.push(`fit guidance from those measurements: ${item.fitNote.trim()}`);
  }
  return parts.filter(Boolean).join(", ");
}

function outfitFragment(
  equipped: Partial<Record<Slot, ItemRow | null>>,
  heightCm: number | null,
): string {
  const outer = equipped.outer ? itemFragment(equipped.outer) : "";
  const tops = equipped.tops ? itemFragment(equipped.tops) : DEFAULT_SLOT_TEXT.tops;
  const bottoms = equipped.bottoms ? itemFragment(equipped.bottoms) : DEFAULT_SLOT_TEXT.bottoms;
  const shoes = equipped.shoes ? itemFragment(equipped.shoes) : DEFAULT_SLOT_TEXT.shoes;
  const upper = outer
    ? `wearing as the outer layer: ${outer}, worn over ${tops}`
    : `wearing on the upper body: ${tops}, no outerwear`;
  const heightNote = heightCm
    ? ` The wearer is ${Math.round(heightCm)}cm tall; use any garment measurements above to place hems and lengths at the correct height on this body.`
    : "";
  return `${upper}. Lower body: ${bottoms}. On the feet: ${shoes}.${heightNote} Every garment must match its description exactly in color, silhouette, length and details, including how it looks from this viewing angle.`;
}

// Precise body orientation per turntable step. 0deg faces the camera;
// increasing degrees rotate toward the person's right-side profile (90deg),
// then the back (180deg), then the left-side profile (270deg).
function angleFragment(angle: Angle): string {
  const pose = "relaxed natural pose, arms at the sides, feet in the same position";
  switch (angle) {
    case "front":
      return `standing straight facing the camera (0 degrees, front view), face fully visible and looking at the camera, ${pose}`;
    case "deg30":
      return `body turned exactly 30 degrees from front toward the right-side profile, three-quarter front view showing more of the person's right side, face in three-quarter view still clearly visible and turned toward the right edge of the frame, ${pose}`;
    case "deg60":
      return `body turned exactly 60 degrees from front toward the right-side profile, mostly side-on with a sliver of the front still visible, face mostly in profile looking toward the right edge of the frame, ${pose}`;
    case "right":
      return `standing in right-side profile view (90 degrees), body turned so the right side faces the camera, face in profile looking toward the right edge of the frame, ${pose}`;
    case "deg120":
      return `body turned exactly 120 degrees from front, three-quarter back view showing the person's right side and most of the back, face mostly hidden with only the right cheek edge possibly visible, looking toward the right edge of the frame, ${pose}`;
    case "deg150":
      return `body turned exactly 150 degrees from front, mostly back view with a sliver of the person's right side still visible, face not visible, back of the head and hairstyle visible, ${pose}`;
    case "back":
      return `standing with their back fully to the camera (180 degrees), face not visible, back of the head and hairstyle visible, showing the back design of the outfit, ${pose}`;
    case "deg210":
      return `body turned exactly 210 degrees from front, mostly back view with a sliver of the person's left side still visible, face not visible, back of the head and hairstyle visible, ${pose}`;
    case "deg240":
      return `body turned exactly 240 degrees from front, three-quarter back view showing the person's left side and most of the back, face mostly hidden with only the left cheek edge possibly visible, looking toward the left edge of the frame, ${pose}`;
    case "left":
      return `standing in left-side profile view (270 degrees), body turned so the left side faces the camera, face in profile looking toward the left edge of the frame, ${pose}`;
    case "deg300":
      return `body turned exactly 300 degrees from front toward the left-side profile, mostly side-on with a sliver of the front still visible, face mostly in profile looking toward the left edge of the frame, ${pose}`;
    case "deg330":
      return `body turned exactly 330 degrees from front toward the left-side profile, three-quarter front view showing more of the person's left side, face in three-quarter view still clearly visible and turned toward the left edge of the frame, ${pose}`;
  }
}

// What the first reference image(s) are for one generated angle.
type BaseReference =
  | { kind: "photos"; count: number }
  | { kind: "saved-same-angle" }
  | { kind: "saved-neighbor-angle"; baseDeg: number }
  | { kind: "saved-fill"; baseDegs: number[] }
  | { kind: "variation" };

// Fixed turntable framing, identical for every angle and every generation,
// so background size and subject scale never jump while rotating.
const FRAMING_SPEC =
  "FIXED FRAMING (identical in every frame): vertical 2:3 portrait canvas, the person's full body height occupies exactly 88% of the frame height, the top of the head sits at 6% of the frame height from the top edge, the soles of the shoes sit at 94% of the frame height, the body is horizontally centered, camera at chest height, same camera distance in every frame, plain solid light-gray studio background (hex #EDEDEF) filling the whole frame with no gradient, no vignette, no floor line, no props, soft even daylight, same lighting in every frame. ";

function studioPrompt(
  profile: ProfileRow,
  equipped: Partial<Record<Slot, ItemRow | null>>,
  angle: Angle,
  hairstyle: string,
  base: BaseReference,
  garmentReferenceCount: number,
): string {
  const deg = ANGLE_DEG[angle];
  const keepPerson =
    "Keep the face identity, hairstyle, hair color, skin tone, body proportions, skeleton/frame, height impression, pose, camera distance, framing and studio background exactly the same — do not regenerate, beautify, slim or alter the face or body in any way. ";
  const keepFaceOnly =
    "Keep the face identity EXACTLY the same — same face shape, eyes, eyebrows, nose, lips, jawline, ears, skin tone and age, unmistakably the same individual; do not regenerate, beautify, slim or alter the face in any way. Keep the same pose, the same plain black t-shirt, black denim jeans and black sneakers, and the same studio background and framing. Change ONLY the hairstyle and the body frame as described below. ";
  let identity: string;
  if (base.kind === "saved-same-angle") {
    identity =
      `The first reference image is this person's saved avatar: a full-body studio photo of the exact same person wearing a plain black t-shirt and black denim jeans, shot from the same ${deg}-degree angle as the image you must generate. Treat that saved avatar as the fixed base and change ONLY the clothing. ` +
      keepPerson +
      "Replace the black t-shirt and black denim with the outfit described below, keeping the same person underneath. ";
  } else if (base.kind === "saved-neighbor-angle") {
    identity =
      `The first reference image is this person's saved avatar: a full-body studio photo of the exact same person wearing a plain black t-shirt and black denim jeans, shot from ${base.baseDeg} degrees. Generate the exact same person rotated to ${deg} degrees, changing ONLY the clothing and the rotation. ` +
      keepPerson +
      "Replace the black t-shirt and black denim with the outfit described below, keeping the same person underneath. ";
  } else if (base.kind === "saved-fill") {
    identity =
      `The first ${base.baseDegs.length} reference image(s) are this person's saved avatar: full-body studio photos of the exact same person wearing a plain black t-shirt, black denim jeans and black sneakers, shot from ${base.baseDegs.join(" and ")} degrees. Generate the exact same person, in the exact same black t-shirt, black denim jeans and black sneakers, rotated to exactly ${deg} degrees — this is one frame of a 12-direction turntable, so the rotation must sit precisely between the reference angles. Change ONLY the rotation; do not change the clothing. ` +
      keepPerson;
  } else if (base.kind === "variation") {
    identity =
      `The first reference image is this person's saved avatar: a full-body studio photo of the exact same person wearing a plain black t-shirt and black denim jeans, shot from the same ${deg}-degree angle as the image you must generate. Treat that saved avatar as the fixed face-locked base and transform it. ` +
      keepFaceOnly;
  } else {
    identity =
      base.count > 0
        ? `The first ${base.count} reference image(s) are photos of the exact same person who must appear in the generated image. Preserve this person's face identity precisely: same face shape, eyes, eyebrows, nose, lips, jawline, ears, skin tone and age, so they are unmistakably the same individual. Do not beautify, slim the face, or turn them into a different model. `
        : "";
  }
  const garmentRefs =
    garmentReferenceCount > 0
      ? `The remaining ${garmentReferenceCount} reference image(s) are product photos/screenshots of the exact garments to wear; reproduce those garments faithfully (color, pattern, silhouette, details) and ignore any shop UI, text overlays, backgrounds or other models in them. `
      : "";
  const hairstyleText =
    base.kind === "photos" || base.kind === "variation"
      ? hairstyleFragment(hairstyle, profile.hairstyleCustom)
      : "keep the exact same hairstyle, hair length, parting and hair color as in the saved avatar reference image";
  return (
    `Photorealistic full-body fashion photograph, sharp focus, editorial lookbook style, one frame of a 12-direction turntable (30-degree steps) of the same person in the same outfit, nothing cropped, no text, no watermark. ` +
    FRAMING_SPEC +
    identity +
    garmentRefs +
    `The person: ${personFragment(profile)}${base.kind === "variation" ? " (ignore any hairstyle mentioned in that description; the hairstyle below replaces it)" : ""}, ${angleFragment(angle)}. ` +
    `Hairstyle: ${hairstyleText}. ` +
    outfitFragment(equipped, profile.heightCm)
  );
}

// Spawn the background agent task that generates views with the user's own
// reference photos as identity references (ctx.tool.generate_media is
// text-only, so likeness-critical generation goes through the agent's
// image generation with the photos attached). Each finished view is saved
// back through saveGeneratedView.
// Existing saved-avatar angles bracketing a missing angle (for the fill):
// the nearest saved view on each side around the circle.
function bracketingSavedAngles(keys: ViewKeys, target: Angle): Angle[] {
  const available = ALL_ANGLES.filter((a) => keys[a]);
  if (available.length === 0) return [];
  if (available.length === 1) return available;
  const deg = ANGLE_DEG[target];
  let prev: Angle | null = null;
  let next: Angle | null = null;
  for (const a of available) {
    if (ANGLE_DEG[a] < deg && (prev === null || ANGLE_DEG[a] > ANGLE_DEG[prev])) prev = a;
    if (ANGLE_DEG[a] > deg && (next === null || ANGLE_DEG[a] < ANGLE_DEG[next])) next = a;
  }
  prev ??= available[available.length - 1] ?? null;
  next ??= available[0] ?? null;
  return [prev, next].filter((a): a is Angle => a !== null);
}

function nearestSavedAngle(keys: ViewKeys, target: Angle): Angle | null {
  let best: Angle | null = null;
  let bestDist = Infinity;
  for (const a of ALL_ANGLES) {
    if (!keys[a]) continue;
    const diff = Math.abs(ANGLE_DEG[a] - ANGLE_DEG[target]);
    const dist = Math.min(diff, 360 - diff);
    if (dist < bestDist) {
      bestDist = dist;
      best = a;
    }
  }
  return best;
}

async function spawnGeneration(
  ctx: Ctx,
  job: JobRow,
  profile: ProfileRow,
  equipped: Partial<Record<Slot, ItemRow | null>>,
  angles: Angle[],
): Promise<JobRow> {
  const db = ctx.db<typeof schema>();
  // Outfit / try-on generation uses the locked saved avatar as the base
  // reference when one exists: the face and body are not regenerated, only
  // the clothing is swapped. Avatar generation itself (and outfit
  // generation before an avatar is saved) uses the registered photos.
  // A "saved-avatar" job fills the locked avatar's missing turntable
  // directions from its existing views, without remaking them.
  const savedKeys = savedAvatarViewKeys(profile);
  const useSavedBase = job.kind !== "avatar" && hasSavedAvatar(profile);
  const isVariation = job.kind === "variation";
  const photos = await db
    .select()
    .from(schema.profilePhotos)
    .orderBy(asc(schema.profilePhotos.id));
  if (!useSavedBase && photos.length === 0) {
    throw new Error("先に自分の写真を登録してね。写真を参照して生成するよ");
  }
  const garmentItems = (["outer", "tops", "bottoms", "shoes"] as Slot[])
    .map((slot) => equipped[slot])
    .filter((item): item is ItemRow => Boolean(item));
  const garmentKeys = garmentItems.map((item) => item.sourceBlobKey);

  const plans = angles.map((angle) => {
    let baseKeys: string[];
    let base: BaseReference;
    if (job.kind === "saved-avatar") {
      const neighbors = bracketingSavedAngles(savedKeys, angle);
      baseKeys = neighbors
        .map((a) => savedKeys[a])
        .filter((k): k is string => Boolean(k));
      if (baseKeys.length === 0) {
        throw new Error("保存済みアバターの画像が見つからなかったよ");
      }
      base = { kind: "saved-fill", baseDegs: neighbors.map((a) => ANGLE_DEG[a]) };
    } else if (isVariation && savedKeys[angle]) {
      baseKeys = [savedKeys[angle] as string];
      base = { kind: "variation" };
    } else if (useSavedBase && savedKeys[angle]) {
      baseKeys = [savedKeys[angle] as string];
      base = { kind: "saved-same-angle" };
    } else if (useSavedBase) {
      const nearest = nearestSavedAngle(savedKeys, angle);
      const key = nearest ? savedKeys[nearest] : null;
      if (nearest && key) {
        baseKeys = [key];
        base = { kind: "saved-neighbor-angle", baseDeg: ANGLE_DEG[nearest] };
      } else {
        baseKeys = photos.map((p) => p.blobKey);
        base = { kind: "photos", count: photos.length };
      }
    } else {
      baseKeys = photos.map((p) => p.blobKey);
      base = { kind: "photos", count: photos.length };
    }
    return {
      angle,
      label: ANGLE_LABEL[angle],
      referenceKeys: [...baseKeys, ...garmentKeys],
      prompt: studioPrompt(profile, equipped, angle, job.hairstyle, base, garmentItems.length),
    };
  });

  const allKeys = [...new Set(plans.flatMap((plan) => plan.referenceKeys))];
  const intro =
    job.kind === "variation"
      ? `顔ロック変換です。保存済みアバター（黒T・黒デニム）の各方向を土台に、顔・同一人物は完全維持したまま髪型と体型（骨格）だけを変更してください。顔をゼロから生成し直すのは禁止です。正面（front）を最初に生成・保存し、残りは書かれた順に1枚ずつ変換・保存してください。`
      : job.kind === "saved-avatar"
      ? `保存済みアバター（黒T・黒デニム）の既存方向を土台の参照画像として、不足している方向だけを追加生成する方式です。既存方向は作り直さず、顔・髪型・体型・服装（黒T・黒デニム・黒シューズ）を同一に保ってください。文章だけの生成は禁止です。`
      : useSavedBase
        ? `保存済みアバター（黒T・黒デニム）を土台の参照画像として使い、服だけを着せ替える方式です。顔・髪型・体型を新規生成しないでください。文章だけの生成は禁止です。`
        : `ユーザーの登録写真を identity reference として直接渡して生成する方式です。文章だけの生成は禁止です。`;
  const message = [
    `バーチャル試着アプリ（slug: ${ctx.slug}）の生成ジョブ #${job.id} を実行してください。`,
    intro,
    ``,
    `## 参照画像ファイルの特定`,
    `このSpaceのディレクトリ: ${ctx.spaceDir}`,
    `画像は ctx.blobs に保存されており、実ファイルは ${ctx.spaceDir}/blobs/ 配下にあります。${ctx.spaceDir}/blobs/index.sqlite がキー→オブジェクトの対応表です（スキーマを確認して引いてください）。次の全キーの実ファイルパスを特定してください。`,
    ...allKeys.map((key) => `- ${key}`),
    `ファイルが特定できない場合は、推測で生成せず failGenerationJob アクション（jobId: ${job.id}, error: 理由）で失敗を報告して終了してください。`,
    ``,
    `## 生成（${plans.length}枚、1枚ずつ順番に）`,
    `各方向について media.image_gen を1回呼び、images にはその方向のセクションに書かれた参照画像キーを、書かれた順番どおり全部渡してください（土台／顔写真が先、服の商品画像が後）。prompt は下記の英文をそのまま使ってください（縦長ポートレート）。生成できたら即座に artifact.invoke_action で slug "${ctx.slug}" の saveGeneratedView を呼び、args は {"jobId": ${job.id}, "angle": "<方向>", "image": {"$file": "<生成画像ファイルのパス>"}} として保存してください。保存してから次の方向へ進んでください。`,
    ...plans.flatMap((plan) => [
      ``,
      `### angle: ${plan.angle}（${plan.label}）`,
      `参照画像キー（この順で images に渡す）: ${plan.referenceKeys.join(", ")}`,
      plan.prompt,
    ]),
    ``,
    `## 注意`,
    job.kind === "variation"
      ? `- 顔の同一性が最優先です。変更してよいのは髪型と体型（骨格）だけで、別人化・美化・顔痩せはNG。服装は黒T・黒デニム・黒シューズのまま。`
      : useSavedBase || job.kind === "saved-avatar"
        ? `- 保存済みアバターの顔・髪型・体型・ポーズ・画角をそのまま保ってください。別人化・美化・顔痩せはNG。`
      : `- 顔の同一性が最優先です。別人・美化・顔痩せはNG。`,
    `- 12方向ターンテーブルの1フレームとして、カメラ距離・構図・背景・光を全方向で揃えてください。`,
    `- 背景・フレーミング正規化（必須）: 保存前に各生成画像を 1024x1536px（2:3）のキャンバスへ正規化してください。被写体の全身高がキャンバス高の約88%・頭頂が上から約6%・足裏が約94%・水平中央になるよう、切り抜きで頭や足を欠かさず、余白は背景色 #EDEDEF で埋めてください（Python PIL等でパディング／リサイズ。被写体を歪ませないこと）。正規化後のファイルを saveGeneratedView に渡してください。全方向で同じキャンバス・同じ背景・同じ被写体サイズに揃えることが目的です。`,
    `- 途中で失敗したら、成功済みの保存はそのままに、failGenerationJob（jobId: ${job.id}）で理由を報告してください。`,
    `- 全方向の保存が終われば完了です。チャットへの報告は不要です。`,
  ].join("\n");
  const result = await ctx.agent.spawnTask(message, {
    expectsAction: "saveGeneratedView",
    dedupeKey: `generation-job-${job.id}`,
  });
  if (!result.ok) {
    const [failed] = await db
      .update(schema.generationJobs)
      .set({ status: "failed", error: result.error, updatedAt: new Date() })
      .where(eq(schema.generationJobs.id, job.id))
      .returning();
    void failed;
    throw new Error("生成を開始できなかったよ。少し待ってもう一度試してね");
  }
  const [updated] = await db
    .update(schema.generationJobs)
    .set({ status: "pending", taskId: result.taskId, updatedAt: new Date() })
    .where(eq(schema.generationJobs.id, job.id))
    .returning();
  return updated ?? job;
}

async function findActiveJob(
  ctx: Ctx,
  kind: JobRow["kind"],
  target: { renderId?: number; itemId?: number; variationId?: number },
): Promise<JobRow | undefined> {
  const db = ctx.db<typeof schema>();
  const active = await db
    .select()
    .from(schema.generationJobs)
    .orderBy(desc(schema.generationJobs.id));
  return active.find(
    (j) =>
      (j.status === "pending" || j.status === "queued") &&
      j.kind === kind &&
      (j.renderId ?? null) === (target.renderId ?? null) &&
      (j.itemId ?? null) === (target.itemId ?? null) &&
      (j.variationId ?? null) === (target.variationId ?? null),
  );
}

async function insertGenerationJob(
  ctx: Ctx,
  kind: JobRow["kind"],
  profile: ProfileRow,
  angles: Angle[],
  target: { renderId?: number; itemId?: number; variationId?: number },
  status: "pending" | "queued",
): Promise<JobRow> {
  const db = ctx.db<typeof schema>();
  const [job] = await db
    .insert(schema.generationJobs)
    .values({
      kind,
      variationId: target.variationId ?? null,
      renderId: target.renderId ?? null,
      itemId: target.itemId ?? null,
      hairstyle:
        kind === "avatar" || kind === "variation"
          ? profile.hairstyle
          : effectiveHairstyle(profile),
      status,
      expectedCount: angles.length,
    })
    .returning();
  if (!job) throw new Error("生成ジョブの作成に失敗したよ");
  return job;
}

async function createGenerationJob(
  ctx: Ctx,
  kind: JobRow["kind"],
  profile: ProfileRow,
  equipped: Partial<Record<Slot, ItemRow | null>>,
  angles: Angle[],
  target: { renderId?: number; itemId?: number; variationId?: number },
): Promise<JobRow> {
  // One active job per target: reuse instead of double-generating.
  const existing = await findActiveJob(ctx, kind, target);
  if (existing) return existing;
  const job = await insertGenerationJob(ctx, kind, profile, angles, target, "pending");
  return spawnGeneration(ctx, job, profile, equipped, angles);
}

// Start the saved-avatar direction fill if the locked avatar is missing
// turntable directions. Returns the fill job, or null when already complete.
async function ensureSavedAvatarFill(ctx: Ctx, profile: ProfileRow): Promise<JobRow | null> {
  if (!hasSavedAvatar(profile)) return null;
  const missing = missingAngles(savedAvatarViewKeys(profile));
  if (missing.length === 0) return null;
  return createGenerationJob(ctx, "saved-avatar", profile, {}, missing, {});
}

// Outfit generation queues behind the saved-avatar fill so all 12 outfit
// angles can use the same-angle saved avatar as their base reference.
async function createRenderJob(
  ctx: Ctx,
  profile: ProfileRow,
  equipped: Partial<Record<Slot, ItemRow | null>>,
  angles: Angle[],
  renderId: number,
): Promise<JobRow> {
  const existing = await findActiveJob(ctx, "render", { renderId });
  if (existing) return existing;
  const fill = await ensureSavedAvatarFill(ctx, profile);
  if (fill) {
    return insertGenerationJob(ctx, "render", profile, angles, { renderId }, "queued");
  }
  const job = await insertGenerationJob(ctx, "render", profile, angles, { renderId }, "pending");
  return spawnGeneration(ctx, job, profile, equipped, angles);
}

async function failQueuedJobs(ctx: Ctx, reason: string): Promise<void> {
  const db = ctx.db<typeof schema>();
  const queued = await db
    .select()
    .from(schema.generationJobs)
    .where(eq(schema.generationJobs.status, "queued"));
  for (const job of queued) {
    await db
      .update(schema.generationJobs)
      .set({ status: "failed", error: reason, updatedAt: new Date() })
      .where(eq(schema.generationJobs.id, job.id));
  }
}

// When nothing is generating, start the oldest queued outfit job (its
// angles are recomputed from what the render still misses).
async function advanceQueue(ctx: Ctx): Promise<void> {
  const db = ctx.db<typeof schema>();
  const jobs = await db
    .select()
    .from(schema.generationJobs)
    .orderBy(asc(schema.generationJobs.id));
  if (jobs.some((j) => j.status === "pending")) return;
  const queued = jobs.find((j) => j.status === "queued");
  if (!queued || queued.kind !== "render" || !queued.renderId) return;
  const profile = await loadProfile(ctx);
  const renderRows = await db
    .select()
    .from(schema.renders)
    .where(eq(schema.renders.id, queued.renderId));
  const render = renderRows[0];
  if (!profile || !render) {
    await db
      .update(schema.generationJobs)
      .set({ status: "failed", error: "生成に失敗したよ。もう一度試してね", updatedAt: new Date() })
      .where(eq(schema.generationJobs.id, queued.id));
    return;
  }
  // Saved avatar still incomplete (fill failed or was removed): fail the
  // queued outfit instead of generating from mismatched angles.
  if (hasSavedAvatar(profile) && missingAngles(savedAvatarViewKeys(profile)).length > 0) {
    await db
      .update(schema.generationJobs)
      .set({
        status: "failed",
        error: "アバターの方向補完が終わらなかったよ。もう一度試してね",
        updatedAt: new Date(),
      })
      .where(eq(schema.generationJobs.id, queued.id));
    return;
  }
  const angles = missingAngles(renderViewKeys(render));
  if (angles.length === 0) {
    await db
      .update(schema.generationJobs)
      .set({ status: "done", updatedAt: new Date() })
      .where(eq(schema.generationJobs.id, queued.id));
    return;
  }
  const [job] = await db
    .update(schema.generationJobs)
    .set({ status: "pending", expectedCount: angles.length, updatedAt: new Date() })
    .where(eq(schema.generationJobs.id, queued.id))
    .returning();
  if (!job) return;
  try {
    const equipped = await equippedFromSelection(ctx, render);
    await spawnGeneration(ctx, job, profile, equipped, angles);
  } catch {
    await db
      .update(schema.generationJobs)
      .set({ status: "failed", error: "生成を開始できなかったよ。もう一度試してね", updatedAt: new Date() })
      .where(eq(schema.generationJobs.id, job.id));
  }
}

// Mark stale pending jobs failed when their agent task died without saving.
async function reconcileJobs(ctx: Ctx): Promise<void> {
  const db = ctx.db<typeof schema>();
  const pending = await db
    .select()
    .from(schema.generationJobs)
    .where(eq(schema.generationJobs.status, "pending"));
  for (const job of pending) {
    let failure: string | null = null;
    if (job.taskId) {
      try {
        const status = await ctx.agent.status(job.taskId);
        if (status.status === "failed") {
          failure = "生成に失敗したよ。もう一度試してね";
        } else if (
          status.status === "completed" &&
          status.returnContractStatus === "unsatisfied"
        ) {
          failure = "生成が途中で終わっちゃったよ。もう一度試してね";
        } else if (
          status.status === "not_found" &&
          Date.now() - job.updatedAt.getTime() > 25 * 60 * 1000
        ) {
          failure = "生成がタイムアウトしたよ。もう一度試してね";
        }
      } catch {
        // Status lookup is best-effort; leave the job pending.
      }
    }
    if (failure) {
      await db
        .update(schema.generationJobs)
        .set({ status: "failed", error: failure, updatedAt: new Date() })
        .where(eq(schema.generationJobs.id, job.id));
      if (job.kind === "saved-avatar") {
        await failQueuedJobs(ctx, "アバターの方向補完に失敗したよ。もう一度試してね");
      }
    }
  }
  await advanceQueue(ctx);
}

const AVATAR_VIEW_COLUMN = {
  front: "avatarBlobKey",
  right: "avatarRightBlobKey",
  back: "avatarBackBlobKey",
  left: "avatarLeftBlobKey",
} as const satisfies Record<CardinalAngle, keyof ProfileRow>;

const RENDER_VIEW_COLUMN = {
  front: "frontBlobKey",
  right: "rightBlobKey",
  back: "backBlobKey",
  left: "leftBlobKey",
} as const satisfies Record<CardinalAngle, keyof RenderRow>;

// Profile update payload that stores one generated view (cardinal column or
// extra-views JSON), given the current row.
function avatarViewUpdate(
  profile: ProfileRow,
  angle: Angle,
  key: string,
): Partial<ProfileRow> {
  if (isCardinal(angle)) return { [AVATAR_VIEW_COLUMN[angle]]: key };
  const extra = parseExtraViews(profile.avatarExtraViewsJson);
  extra[angle] = key;
  return { avatarExtraViewsJson: JSON.stringify(extra) };
}

function savedAvatarViewUpdate(
  profile: ProfileRow,
  angle: Angle,
  key: string,
): Partial<ProfileRow> {
  if (isCardinal(angle)) return { [SAVED_AVATAR_COLUMN[angle]]: key };
  const extra = parseExtraViews(profile.savedAvatarExtraViewsJson);
  extra[angle] = key;
  return { savedAvatarExtraViewsJson: JSON.stringify(extra) };
}

function renderViewUpdate(
  render: RenderRow,
  angle: Angle,
  key: string,
): Partial<RenderRow> {
  if (isCardinal(angle)) return { [RENDER_VIEW_COLUMN[angle]]: key };
  const extra = parseExtraViews(render.extraViewsJson);
  extra[angle] = key;
  return { extraViewsJson: JSON.stringify(extra) };
}


// ---- Face-lock variations -------------------------------------------------
// A variation is the saved avatar transformed to one hairstyle/skeleton
// combination, keeping the exact same face. Completed variations are cached
// so switching back is instant, with no generation.
type AvatarSettings = {
  hairstyle: string;
  hairstyleCustom: string;
  skeletonType: SkeletonType;
  shoulderWidth: number;
  neckLength: number;
  legLength: number;
};

function currentSettings(profile: ProfileRow): AvatarSettings {
  const parsed = skeletonEnum.safeParse(profile.skeletonType);
  return {
    hairstyle: profile.hairstyle,
    hairstyleCustom: profile.hairstyle === "custom" ? profile.hairstyleCustom.trim() : "",
    skeletonType: parsed.success ? parsed.data : "wave",
    shoulderWidth: profile.shoulderWidth,
    neckLength: profile.neckLength,
    legLength: profile.legLength,
  };
}

function savedSettings(profile: ProfileRow): AvatarSettings {
  const parsed = skeletonEnum.safeParse(profile.savedSkeletonType);
  const current = currentSettings(profile);
  return {
    hairstyle: profile.savedHairstyle,
    hairstyleCustom:
      profile.savedHairstyle === "custom" ? profile.savedHairstyleCustom.trim() : "",
    skeletonType: parsed.success ? parsed.data : current.skeletonType,
    shoulderWidth: profile.savedShoulderWidth ?? profile.shoulderWidth,
    neckLength: profile.savedNeckLength ?? profile.neckLength,
    legLength: profile.savedLegLength ?? profile.legLength,
  };
}

function settingsKey(settings: AvatarSettings): string {
  return [
    settings.hairstyle,
    settings.hairstyleCustom,
    settings.skeletonType,
    settings.shoulderWidth,
    settings.neckLength,
    settings.legLength,
  ].join("|");
}

function variationViewKeys(row: VariationRow): ViewKeys {
  let parsed: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(row.viewsJson);
    if (typeof value === "object" && value !== null) {
      parsed = value as Record<string, unknown>;
    }
  } catch {
    parsed = {};
  }
  const keys = {} as ViewKeys;
  for (const angle of ALL_ANGLES) {
    const value = parsed[angle];
    keys[angle] = typeof value === "string" && value ? value : null;
  }
  return keys;
}

async function variationToOut(ctx: Ctx, row: VariationRow) {
  const keys = variationViewKeys(row);
  return {
    id: row.id,
    hairstyle: row.hairstyle,
    hairstyleCustom: row.hairstyleCustom,
    skeletonType: skeletonEnum.safeParse(row.skeletonType).success
      ? (row.skeletonType as SkeletonType)
      : "wave",
    shoulderWidth: row.shoulderWidth,
    neckLength: row.neckLength,
    legLength: row.legLength,
    views: await viewsToOut(ctx, keys),
    complete: missingAngles(keys).length === 0,
    createdAt: row.createdAt.toISOString(),
  };
}

async function allVariationBlobKeys(ctx: Ctx): Promise<Set<string>> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.avatarVariations);
  const keys = new Set<string>();
  for (const row of rows) {
    for (const key of Object.values(variationViewKeys(row))) {
      if (key) keys.add(key);
    }
  }
  return keys;
}

// Snapshot the current saved avatar into the variation cache under its own
// settings, so switching away and back never needs regeneration.
async function snapshotSavedAsVariation(ctx: Ctx, profile: ProfileRow): Promise<void> {
  if (!hasSavedAvatar(profile)) return;
  const settings = savedSettings(profile);
  const keys = savedAvatarViewKeys(profile);
  const views: Record<string, string> = {};
  for (const angle of ALL_ANGLES) {
    const key = keys[angle];
    if (key) views[angle] = key;
  }
  const db = ctx.db<typeof schema>();
  await db
    .insert(schema.avatarVariations)
    .values({
      settingsKey: settingsKey(settings),
      hairstyle: settings.hairstyle,
      hairstyleCustom: settings.hairstyleCustom,
      skeletonType: settings.skeletonType,
      shoulderWidth: settings.shoulderWidth,
      neckLength: settings.neckLength,
      legLength: settings.legLength,
      viewsJson: JSON.stringify(views),
    })
    .onConflictDoUpdate({
      target: schema.avatarVariations.settingsKey,
      set: { viewsJson: JSON.stringify(views) },
    });
}

// Copy a variation's available views into the saved (and visible) avatar and
// record its settings as the saved snapshot. Angles the variation does not
// have yet keep the previous saved view until generation mirrors them in.
async function applyVariationToSaved(
  ctx: Ctx,
  profile: ProfileRow,
  variation: VariationRow,
): Promise<void> {
  await snapshotSavedAsVariation(ctx, profile);
  const keys = variationViewKeys(variation);
  const update: Partial<ProfileRow> = {
    hairstyle: variation.hairstyle,
    hairstyleCustom: variation.hairstyleCustom,
    skeletonType: variation.skeletonType,
    shoulderWidth: variation.shoulderWidth,
    neckLength: variation.neckLength,
    legLength: variation.legLength,
    savedAvatarAt: new Date(),
    savedHairstyle: variation.hairstyle,
    savedHairstyleCustom: variation.hairstyleCustom,
    savedSkeletonType: variation.skeletonType,
    savedShoulderWidth: variation.shoulderWidth,
    savedNeckLength: variation.neckLength,
    savedLegLength: variation.legLength,
    appliedVariationId: missingAngles(keys).length === 0 ? null : variation.id,
    updatedAt: new Date(),
  };
  let next = { ...profile };
  for (const angle of ALL_ANGLES) {
    const key = keys[angle];
    if (!key) continue;
    Object.assign(update, savedAvatarViewUpdate(next, angle, key));
    Object.assign(update, avatarViewUpdate(next, angle, key));
    next = { ...next, ...update };
  }
  const db = ctx.db<typeof schema>();
  await db.update(schema.profile).set(update).where(eq(schema.profile.id, 1));
}

// Search the web for this product's size chart and extract measurements.
// Only numbers that actually appear in the search snippets are kept; when the
// product cannot be identified confidently, the item is marked not_found.
async function searchDimensions(ctx: Ctx, item: ItemRow, query: string): Promise<ItemRow> {
  const db = ctx.db<typeof schema>();
  const searchQuery = /寸法|サイズ表|着丈|身幅/.test(query) ? query : `${query} サイズ表 寸法`;
  let extracted: {
    found: boolean;
    dimensionsText: string;
    fitNote: string;
    sourceIndices: number[];
  };
  let results: { title: string; url: string | null; snippet: string | null }[] = [];
  try {
    const response = await ctx.tool.web_search(searchQuery, {
      language_code: "ja",
      timeout_secs: 30,
    });
    results = response.content.results.slice(0, 8);
    if (results.length === 0) throw new Error("no results");
    const snippets = results
      .map((r, i) => `[${i}] ${r.title}\n${(r.snippet ?? "").slice(0, 1600)}`)
      .join("\n\n");
    extracted = await ctx.inference.complete(
      `You are identifying the exact garment measurements of one clothing product from web search snippets.\n` +
        `Product: brand="${item.brand}", name="${item.name}", size="${item.sizeLabel}", description="${item.garmentDesc}".\n` +
        `Search snippets:\n${snippets}\n\n` +
        `Rules: only report measurements that are explicitly written in the snippets for THIS product. ` +
        `If a size is given for the product, report that size's measurements; otherwise list measurements per size compactly. ` +
        `If the snippets are about a different product, are ambiguous between multiple products, or contain no measurements, set found=false and leave the texts empty. Never estimate or invent numbers. ` +
        `dimensionsText: compact Japanese text of the measurements (e.g. "L: 着丈72cm / 身幅58.5cm / 肩幅54cm / 袖丈55cm"). ` +
        `fitNote: the same information as a short English fit description for an image prompt, including where hems would fall. ` +
        `sourceIndices: indices of the snippets the measurements came from.`,
      {
        schema: z.object({
          found: z.boolean(),
          dimensionsText: z.string(),
          fitNote: z.string(),
          sourceIndices: z.array(z.number().int()),
        }),
        timeout_secs: 60,
      },
    );
  } catch {
    const [updated] = await db
      .update(schema.items)
      .set({ searchQuery: query, infoStatus: "not_found" })
      .where(eq(schema.items.id, item.id))
      .returning();
    return updated ?? item;
  }
  const found = extracted.found && extracted.dimensionsText.trim().length > 0;
  const sources = extracted.sourceIndices
    .map((i) => results[i])
    .filter((r): r is { title: string; url: string; snippet: string | null } => Boolean(r?.url))
    .map((r) => ({ title: r.title, url: r.url }));
  const [updated] = await db
    .update(schema.items)
    .set({
      searchQuery: query,
      dimensionsText: found ? extracted.dimensionsText.trim() : item.dimensionsText,
      fitNote: found ? extracted.fitNote.trim() : item.fitNote,
      sourcesJson: JSON.stringify(found ? sources : []),
      dimensionSourceUrl: found ? (sources[0]?.url ?? item.dimensionSourceUrl) : item.dimensionSourceUrl,
      infoStatus: found ? "found" : "not_found",
    })
    .where(eq(schema.items.id, item.id))
    .returning();
  return updated ?? item;
}

async function equippedFromSelection(
  ctx: Ctx,
  selection: Selection,
): Promise<Record<Slot, ItemRow | null>> {
  const load = async (id: number | null) => (id ? ((await loadItem(ctx, id)) ?? null) : null);
  return {
    outer: await load(selection.outerId),
    tops: await load(selection.topsId),
    bottoms: await load(selection.bottomsId),
    shoes: await load(selection.shoesId),
  };
}

export const Actions = {
  getState: defineAction({
    description:
      "Returns the profile (reference photos, height, weight, hairstyle, 12-direction turntable avatar), wardrobe items, current slot selection, generated outfit renders, and recent generation jobs.",
    request: z.object({}),
    response: z.object({
      profile: profileOut.nullable(),
      items: z.array(itemOut),
      selection: selectionOut,
      renders: z.array(renderOut),
      jobs: z.array(jobOut),
      variations: z.array(variationOut),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      await reconcileJobs(ctx);
      const [profileRow, itemRows, stateRows, renderRows, jobRows, variationRows] = await Promise.all([
        loadProfile(ctx),
        db.select().from(schema.items).orderBy(desc(schema.items.id)),
        db.select().from(schema.outfitState).where(eq(schema.outfitState.id, 1)),
        db.select().from(schema.renders).orderBy(desc(schema.renders.id)),
        db
          .select()
          .from(schema.generationJobs)
          .orderBy(desc(schema.generationJobs.id))
          .limit(10),
        db.select().from(schema.avatarVariations).orderBy(desc(schema.avatarVariations.id)),
      ]);
      const state = stateRows[0];
      return {
        profile: await profileToOut(ctx, profileRow),
        items: await Promise.all(itemRows.map((row) => itemToOut(ctx, row))),
        selection: {
          outerId: state?.outerId ?? null,
          topsId: state?.topsId ?? null,
          bottomsId: state?.bottomsId ?? null,
          shoesId: state?.shoesId ?? null,
        },
        renders: await Promise.all(renderRows.map((row) => renderToOut(ctx, row))),
        jobs: jobRows.map(jobToOut),
        variations: await Promise.all(variationRows.map((row) => variationToOut(ctx, row))),
      };
    },
  }),

  uploadProfilePhotos: defineAction({
    description:
      "Adds one or more reference photos of the user (up to 8 total) and analyzes them together into an editable English appearance description; more angles improve face likeness.",
    request: z.object({ images: z.array(imageArg).min(1).max(8) }),
    response: z.object({ profile: profileOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const existingPhotos = await db.select().from(schema.profilePhotos);
      if (existingPhotos.length + args.images.length > 8) {
        throw new Error(
          `写真は最大8枚までだよ。今${existingPhotos.length}枚あるから、あと${8 - existingPhotos.length}枚まで追加できるよ`,
        );
      }
      const mimes = args.images.map((img) => checkImageMime(img.mimeType));
      const keys: string[] = [];
      for (const image of args.images) {
        keys.push(await storeImage(ctx, "profile", image));
      }
      const existing = await loadProfile(ctx);
      const previousDesc = existing?.appearanceDesc?.trim();
      let description: string;
      try {
        const result = await ctx.inference.complete(
          `You are preparing a text-to-image prompt fragment that recreates this specific person as a look-alike. ` +
            `You are given ${args.images.length} photo(s) of the same person from possibly different angles and expressions. ` +
            `Cross-reference all of them to pin down stable features precisely: approximate age, gender presentation, ethnicity, face shape and proportions, forehead, eyes (shape, spacing, eyelids), eyebrows, nose, lips, chin/jawline, ears, skin tone, hair color, hair length, hairline, parting and hairstyle in detail, facial hair, and glasses if worn. ` +
            `Ignore clothing, background, pose, lighting, and any other people. ` +
            (previousDesc
              ? `A previous description from earlier photos exists; merge it with what the new photos show, keeping details that are consistent and refining anything the new photos clarify: "${previousDesc}". `
              : "") +
            `Write one dense English descriptive paragraph fragment (start directly with the description, e.g. 'A Japanese man in his early 20s with...') that an image model can use to generate a recognizable look-alike from front, side and back views.`,
          {
            schema: z.object({ description: z.string() }),
            images: args.images.map((img, i) => ({
              dataBase64: img.dataBase64,
              mimeType: mimes[i] ?? "image/jpeg",
              caption: `reference photo ${i + 1} of the user`,
            })),
            timeout_secs: 90,
          },
        );
        description = result.description.trim();
      } catch {
        await Promise.all(keys.map((k) => ctx.blobs.delete(k).catch(() => undefined)));
        throw new Error("写真の解析に失敗したよ。顔がはっきり写った写真でもう一度試してね");
      }
      for (const key of keys) {
        await db.insert(schema.profilePhotos).values({ blobKey: key });
      }
      await db
        .insert(schema.profile)
        .values({
          id: 1,
          photoBlobKey: existing?.photoBlobKey ?? keys[0] ?? null,
          appearanceDesc: description,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.profile.id,
          set: {
            photoBlobKey: existing?.photoBlobKey ?? keys[0] ?? null,
            appearanceDesc: description,
            updatedAt: new Date(),
          },
        });
      ctx.invalidateQueries();
      const out = await profileToOut(ctx, await loadProfile(ctx));
      if (!out) throw new Error("プロフィールの保存に失敗したよ");
      return { profile: out };
    },
  }),

  deleteProfilePhoto: defineAction({
    description: "Deletes one reference photo of the user.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ profile: profileOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.profilePhotos)
        .where(eq(schema.profilePhotos.id, args.id));
      const photo = rows[0];
      if (photo) {
        await db.delete(schema.profilePhotos).where(eq(schema.profilePhotos.id, args.id));
        await ctx.blobs.delete(photo.blobKey).catch(() => undefined);
        const remaining = await db
          .select()
          .from(schema.profilePhotos)
          .orderBy(asc(schema.profilePhotos.id));
        await db
          .update(schema.profile)
          .set({ photoBlobKey: remaining[0]?.blobKey ?? null, updatedAt: new Date() })
          .where(eq(schema.profile.id, 1));
      }
      ctx.invalidateQueries();
      const out = await profileToOut(ctx, await loadProfile(ctx));
      if (!out) throw new Error("プロフィールが見つからなかったよ");
      return { profile: out };
    },
  }),

  updateProfile: defineAction({
    description:
      "Updates height, weight, the editable appearance description, and/or the selected hairstyle on the profile.",
    request: z.object({
      heightCm: z.number().min(100).max(220).nullable().optional(),
      weightKg: z.number().min(25).max(200).nullable().optional(),
      appearanceDesc: z.string().max(3000).optional(),
      hairstyle: hairstyleEnum.optional(),
      hairstyleCustom: z.string().max(500).optional(),
      skeletonType: skeletonEnum.optional(),
      shoulderWidth: z.number().int().min(-3).max(3).optional(),
      neckLength: z.number().int().min(-3).max(3).optional(),
      legLength: z.number().int().min(-3).max(3).optional(),
    }),
    response: z.object({ profile: profileOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const set: Partial<ProfileRow> = { updatedAt: new Date() };
      if (args.heightCm !== undefined) set.heightCm = args.heightCm;
      if (args.weightKg !== undefined) set.weightKg = args.weightKg;
      if (args.appearanceDesc !== undefined) set.appearanceDesc = args.appearanceDesc;
      if (args.hairstyle !== undefined) set.hairstyle = args.hairstyle;
      if (args.hairstyleCustom !== undefined) set.hairstyleCustom = args.hairstyleCustom;
      if (args.skeletonType !== undefined) set.skeletonType = args.skeletonType;
      if (args.shoulderWidth !== undefined) set.shoulderWidth = args.shoulderWidth;
      if (args.neckLength !== undefined) set.neckLength = args.neckLength;
      if (args.legLength !== undefined) set.legLength = args.legLength;
      await db
        .insert(schema.profile)
        .values({ id: 1, ...set })
        .onConflictDoUpdate({ target: schema.profile.id, set });
      ctx.invalidateQueries();
      const out = await profileToOut(ctx, await loadProfile(ctx));
      if (!out) throw new Error("プロフィールの保存に失敗したよ");
      return { profile: out };
    },
  }),

  requestAvatarGeneration: defineAction({
    description:
      "Starts asynchronous generation of the 12-direction (30-degree steps) base avatar (default black outfit) using the user's registered photos as identity references and the selected hairstyle; views appear as they are saved.",
    request: z.object({}),
    response: z.object({ job: jobOut }),
    async handler(ctx) {
      const profile = await loadProfile(ctx);
      if (!profile) throw new Error("先に自分の写真を登録してね");
      const job = await createGenerationJob(ctx, "avatar", profile, {}, ALL_ANGLES, {});
      ctx.invalidateQueries();
      return { job: jobToOut(job) };
    },
  }),

  requestSavedAvatarFill: defineAction({
    description:
      "Generates only the locked saved avatar's missing turntable directions (30-degree steps) from its existing views, keeping face, hairstyle, body and the black tee/denim outfit identical; existing directions are not remade.",
    request: z.object({}),
    response: z.object({ job: jobOut }),
    async handler(ctx) {
      const profile = await loadProfile(ctx);
      if (!profile || !hasSavedAvatar(profile)) {
        throw new Error("保存済みアバターがまだないよ。先にアバターを生成して保存してね");
      }
      const job = await ensureSavedAvatarFill(ctx, profile);
      if (!job) throw new Error("保存アバターはもう12方向揃ってるよ");
      ctx.invalidateQueries();
      return { job: jobToOut(job) };
    },
  }),

  saveAvatar: defineAction({
    description:
      "Locks the current 12-direction turntable avatar (black tee + black denim) as the saved avatar; outfit and try-on generation then use it as the base reference and only swap clothing, without regenerating the face or body.",
    request: z.object({}),
    response: z.object({ profile: profileOut }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const profile = await loadProfile(ctx);
      if (!profile) throw new Error("先に自分の写真を登録してね");
      if (!profile.avatarBlobKey) {
        throw new Error("保存できるアバターがまだないよ。先にアバターを生成してね");
      }
      const previousSaved = Object.values(savedAvatarViewKeys(profile));
      const currentKeys = Object.values(avatarViewKeys(profile));
      await db
        .update(schema.profile)
        .set({
          savedAvatarFrontBlobKey: profile.avatarBlobKey,
          savedAvatarRightBlobKey: profile.avatarRightBlobKey,
          savedAvatarBackBlobKey: profile.avatarBackBlobKey,
          savedAvatarLeftBlobKey: profile.avatarLeftBlobKey,
          savedAvatarExtraViewsJson: profile.avatarExtraViewsJson,
          savedAvatarAt: new Date(),
          savedHairstyle: profile.hairstyle,
          savedHairstyleCustom: profile.hairstyleCustom,
          savedSkeletonType: profile.skeletonType,
          savedShoulderWidth: profile.shoulderWidth,
          savedNeckLength: profile.neckLength,
          savedLegLength: profile.legLength,
          appliedVariationId: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.profile.id, 1));
      const refreshed = await loadProfile(ctx);
      if (refreshed) await snapshotSavedAsVariation(ctx, refreshed);
      // Drop previously saved views that are no longer referenced anywhere
      // (the variation cache may still reference them).
      const cachedKeys = await allVariationBlobKeys(ctx);
      for (const key of previousSaved) {
        if (key && !currentKeys.includes(key) && !cachedKeys.has(key)) {
          await ctx.blobs.delete(key).catch(() => undefined);
        }
      }
      ctx.invalidateQueries();
      const out = await profileToOut(ctx, await loadProfile(ctx));
      if (!out) throw new Error("アバターの保存に失敗したよ");
      return { profile: out };
    },
  }),

  removeSavedAvatar: defineAction({
    description:
      "Removes the locked saved avatar; outfit generation goes back to using the registered photos as identity references.",
    request: z.object({}),
    response: z.object({ profile: profileOut }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const profile = await loadProfile(ctx);
      if (!profile) throw new Error("プロフィールが見つからなかったよ");
      const savedKeys = Object.values(savedAvatarViewKeys(profile));
      const currentKeys = Object.values(avatarViewKeys(profile));
      await db
        .update(schema.profile)
        .set({
          savedAvatarFrontBlobKey: null,
          savedAvatarRightBlobKey: null,
          savedAvatarBackBlobKey: null,
          savedAvatarLeftBlobKey: null,
          savedAvatarExtraViewsJson: "{}",
          savedAvatarAt: null,
          appliedVariationId: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.profile.id, 1));
      const cachedKeys = await allVariationBlobKeys(ctx);
      for (const key of savedKeys) {
        if (key && !currentKeys.includes(key) && !cachedKeys.has(key)) {
          await ctx.blobs.delete(key).catch(() => undefined);
        }
      }
      ctx.invalidateQueries();
      const out = await profileToOut(ctx, await loadProfile(ctx));
      if (!out) throw new Error("保存解除に失敗したよ");
      return { profile: out };
    },
  }),


  requestAvatarVariation: defineAction({
    description:
      "Face-lock hairstyle/body change: transforms the saved avatar's existing views (front first for an instant preview, then the remaining angles in the background) changing only hairstyle and body frame while keeping the exact same face; a cached combination for the current settings returns instantly with no generation, and the saved avatar is not overwritten until confirmVariation.",
    request: z.object({}),
    response: z.object({
      variation: variationOut,
      job: jobOut.nullable(),
      cached: z.boolean(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const profile = await loadProfile(ctx);
      if (!profile || !hasSavedAvatar(profile)) {
        throw new Error("先にアバターを保存してね。保存した顔を土台に変換するよ");
      }
      const settings = currentSettings(profile);
      const key = settingsKey(settings);
      if (key === settingsKey(savedSettings(profile))) {
        throw new Error("今の保存アバターと同じ髪型・体型だよ。設定を変えてから変換してね");
      }
      // Cache the current saved avatar first so switching back is instant.
      await snapshotSavedAsVariation(ctx, profile);
      let rows = await db
        .select()
        .from(schema.avatarVariations)
        .where(eq(schema.avatarVariations.settingsKey, key));
      let variation = rows[0];
      if (!variation) {
        const [inserted] = await db
          .insert(schema.avatarVariations)
          .values({
            settingsKey: key,
            hairstyle: settings.hairstyle,
            hairstyleCustom: settings.hairstyleCustom,
            skeletonType: settings.skeletonType,
            shoulderWidth: settings.shoulderWidth,
            neckLength: settings.neckLength,
            legLength: settings.legLength,
            viewsJson: "{}",
          })
          .returning();
        if (!inserted) throw new Error("変換の準備に失敗したよ");
        variation = inserted;
      }
      const existingKeys = variationViewKeys(variation);
      const savedKeys = savedAvatarViewKeys(profile);
      // Transform only angles the saved avatar actually has, front first so
      // the preview appears as soon as the first image lands.
      const ordered = ["front", ...ALL_ANGLES.filter((a) => a !== "front")] as Angle[];
      const angles = ordered.filter((a) => !existingKeys[a] && savedKeys[a]);
      if (angles.length === 0) {
        ctx.invalidateQueries();
        return {
          variation: await variationToOut(ctx, variation),
          job: null,
          cached: true,
        };
      }
      const job = await createGenerationJob(ctx, "variation", profile, {}, angles, {
        variationId: variation.id,
      });
      rows = await db
        .select()
        .from(schema.avatarVariations)
        .where(eq(schema.avatarVariations.id, variation.id));
      ctx.invalidateQueries();
      return {
        variation: await variationToOut(ctx, rows[0] ?? variation),
        job: jobToOut(job),
        cached: false,
      };
    },
  }),

  confirmVariation: defineAction({
    description:
      "Confirms a face-lock variation (or switches instantly to a cached one): copies its views into the saved avatar, snapshots the previous saved avatar into the cache, and mirrors any still-generating angles in as they finish.",
    request: z.object({ variationId: z.number().int().positive() }),
    response: z.object({ profile: profileOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const profile = await loadProfile(ctx);
      if (!profile) throw new Error("プロフィールが見つからなかったよ");
      const rows = await db
        .select()
        .from(schema.avatarVariations)
        .where(eq(schema.avatarVariations.id, args.variationId));
      const variation = rows[0];
      if (!variation) throw new Error("変換結果が見つからなかったよ");
      if (!variationViewKeys(variation).front) {
        throw new Error("正面プレビューがまだできてないよ。少し待ってね");
      }
      await applyVariationToSaved(ctx, profile, variation);
      ctx.invalidateQueries();
      const out = await profileToOut(ctx, await loadProfile(ctx));
      if (!out) throw new Error("アバターの反映に失敗したよ");
      return { profile: out };
    },
  }),

  saveGeneratedView: defineAction({
    description:
      "Saves one generated view image for a generation job (called by the generation task with the generated file) and marks the job done when all its angles are saved; completing a saved-avatar fill starts any queued outfit generation.",
    request: z.object({
      jobId: z.number().int().positive(),
      angle: angleEnum,
      image: imageArg,
    }),
    response: z.object({ job: jobOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.generationJobs)
        .where(eq(schema.generationJobs.id, args.jobId));
      const job = rows[0];
      if (!job) throw new Error("生成ジョブが見つからなかったよ");
      if (job.status !== "pending") return { job: jobToOut(job) };
      const key = await storeImage(ctx, `generated/${job.kind}`, args.image);
      if (job.kind === "avatar") {
        const profile = await loadProfile(ctx);
        if (profile) {
          const oldKey = avatarViewKeys(profile)[args.angle];
          await db
            .update(schema.profile)
            .set({ ...avatarViewUpdate(profile, args.angle, key), updatedAt: new Date() })
            .where(eq(schema.profile.id, 1));
          // Never delete a view the saved avatar still references.
          const savedKey = savedAvatarViewKeys(profile)[args.angle];
          if (oldKey && oldKey !== key && oldKey !== savedKey) {
            await ctx.blobs.delete(oldKey).catch(() => undefined);
          }
        }
      } else if (job.kind === "saved-avatar") {
        const profile = await loadProfile(ctx);
        if (profile) {
          const oldSavedKey = savedAvatarViewKeys(profile)[args.angle];
          const update: Partial<ProfileRow> = {
            ...savedAvatarViewUpdate(profile, args.angle, key),
            updatedAt: new Date(),
          };
          // When the visible avatar is the saved one, mirror the filled
          // direction into it so the custom tab rotates through all 12 too.
          const avatarKeys = avatarViewKeys(profile);
          const savedKeys = savedAvatarViewKeys(profile);
          const sameAvatar = (["front", "right", "back", "left"] as CardinalAngle[]).every(
            (a) => avatarKeys[a] === savedKeys[a],
          );
          if (sameAvatar) Object.assign(update, avatarViewUpdate(profile, args.angle, key));
          await db.update(schema.profile).set(update).where(eq(schema.profile.id, 1));
          if (oldSavedKey && oldSavedKey !== key && oldSavedKey !== avatarKeys[args.angle]) {
            await ctx.blobs.delete(oldSavedKey).catch(() => undefined);
          }
        }
      } else if (job.kind === "render" && job.renderId) {
        const renderRows = await db
          .select()
          .from(schema.renders)
          .where(eq(schema.renders.id, job.renderId));
        const render = renderRows[0];
        if (render) {
          const oldKey = renderViewKeys(render)[args.angle];
          await db
            .update(schema.renders)
            .set(renderViewUpdate(render, args.angle, key))
            .where(eq(schema.renders.id, job.renderId));
          if (oldKey && oldKey !== key) {
            await ctx.blobs.delete(oldKey).catch(() => undefined);
          }
        }
      } else if (job.kind === "variation" && job.variationId) {
        const variationRows = await db
          .select()
          .from(schema.avatarVariations)
          .where(eq(schema.avatarVariations.id, job.variationId));
        const variation = variationRows[0];
        if (variation) {
          const keys = variationViewKeys(variation);
          const oldKey = keys[args.angle];
          keys[args.angle] = key;
          const views: Record<string, string> = {};
          for (const angle of ALL_ANGLES) {
            const value = keys[angle];
            if (value) views[angle] = value;
          }
          await db
            .update(schema.avatarVariations)
            .set({ viewsJson: JSON.stringify(views) })
            .where(eq(schema.avatarVariations.id, variation.id));
          // Confirmed before completion: mirror each finished angle into
          // the saved avatar right away.
          const profile = await loadProfile(ctx);
          if (profile && profile.appliedVariationId === variation.id) {
            const update: Partial<ProfileRow> = {
              ...savedAvatarViewUpdate(profile, args.angle, key),
              ...avatarViewUpdate(profile, args.angle, key),
              updatedAt: new Date(),
            };
            await db.update(schema.profile).set(update).where(eq(schema.profile.id, 1));
          }
          if (oldKey && oldKey !== key) {
            const cached = await allVariationBlobKeys(ctx);
            const profileNow = await loadProfile(ctx);
            const referenced =
              cached.has(oldKey) ||
              (profileNow &&
                (Object.values(savedAvatarViewKeys(profileNow)).includes(oldKey) ||
                  Object.values(avatarViewKeys(profileNow)).includes(oldKey)));
            if (!referenced) await ctx.blobs.delete(oldKey).catch(() => undefined);
          }
        }
      } else if (job.kind === "tryon" && job.itemId) {
        const item = await loadItem(ctx, job.itemId);
        await db
          .update(schema.items)
          .set({ resultBlobKey: key })
          .where(eq(schema.items.id, job.itemId));
        if (item?.resultBlobKey && item.resultBlobKey !== key) {
          await ctx.blobs.delete(item.resultBlobKey).catch(() => undefined);
        }
      }
      const saved = new Set(jobToOut(job).savedAngles);
      saved.add(args.angle);
      const done = saved.size >= job.expectedCount;
      const [updated] = await db
        .update(schema.generationJobs)
        .set({
          savedAnglesJson: JSON.stringify([...saved]),
          status: done ? "done" : "pending",
          updatedAt: new Date(),
        })
        .where(eq(schema.generationJobs.id, job.id))
        .returning();
      if (done && job.kind === "variation" && job.variationId) {
        const profile = await loadProfile(ctx);
        if (profile && profile.appliedVariationId === job.variationId) {
          await db
            .update(schema.profile)
            .set({ appliedVariationId: null, updatedAt: new Date() })
            .where(eq(schema.profile.id, 1));
        }
      }
      if (done) await advanceQueue(ctx);
      ctx.invalidateQueries();
      return { job: jobToOut(updated ?? job) };
    },
  }),

  failGenerationJob: defineAction({
    description:
      "Marks a generation job as failed with a reason (called by the generation task when it cannot complete).",
    request: z.object({
      jobId: z.number().int().positive(),
      error: z.string().max(1000),
    }),
    response: z.object({ job: jobOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [updated] = await db
        .update(schema.generationJobs)
        .set({ status: "failed", error: args.error, updatedAt: new Date() })
        .where(eq(schema.generationJobs.id, args.jobId))
        .returning();
      if (!updated) throw new Error("生成ジョブが見つからなかったよ");
      if (updated.kind === "saved-avatar") {
        await failQueuedJobs(ctx, "アバターの方向補完に失敗したよ。もう一度試してね");
      } else {
        await advanceQueue(ctx);
      }
      ctx.invalidateQueries();
      return { job: jobToOut(updated) };
    },
  }),

  cancelGenerationJob: defineAction({
    description: "Cancels a pending or queued generation job; late saves for it are ignored.",
    request: z.object({ jobId: z.number().int().positive() }),
    response: z.object({ job: jobOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.generationJobs)
        .where(eq(schema.generationJobs.id, args.jobId));
      const job = rows[0];
      if (!job) throw new Error("生成ジョブが見つからなかったよ");
      if (job.status !== "pending" && job.status !== "queued") {
        return { job: jobToOut(job) };
      }
      const [updated] = await db
        .update(schema.generationJobs)
        .set({
          status: "failed",
          error: "生成をキャンセルしたよ",
          updatedAt: new Date(),
        })
        .where(eq(schema.generationJobs.id, args.jobId))
        .returning();
      if (job.kind === "variation" && job.variationId) {
        const profile = await loadProfile(ctx);
        if (profile && profile.appliedVariationId === job.variationId) {
          await db
            .update(schema.profile)
            .set({ appliedVariationId: null, updatedAt: new Date() })
            .where(eq(schema.profile.id, 1));
        }
      }
      if (job.kind === "saved-avatar") {
        await failQueuedJobs(ctx, "アバターの方向補完をキャンセルしたよ");
      } else if (job.status === "pending") {
        await advanceQueue(ctx);
      }
      ctx.invalidateQueries();
      return { job: jobToOut(updated ?? job) };
    },
  }),

  createItem: defineAction({
    description:
      "Stores a clothing screenshot, analyzes the garment (name, brand, size, price, visible measurements), and when measurements are missing, web-searches the product to find its size chart.",
    request: z.object({
      image: imageArg,
      categoryHint: slotEnum.optional(),
    }),
    response: z.object({ item: itemOut }),
    async handler(ctx, args) {
      const mime = checkImageMime(args.image.mimeType);
      const key = await storeImage(ctx, "source", args.image);
      let analyzed: {
        description: string;
        nameJa: string;
        category: z.infer<typeof categoryEnum>;
        brand: string;
        sizeLabel: string;
        priceYen: number | null;
        dimensionsText: string;
        fitNote: string;
        searchQuery: string;
      };
      try {
        analyzed = await ctx.inference.complete(
          "This is a screenshot from an online clothing shop or resale listing (it may include shop UI, price text, a size chart, or a model wearing the item). Identify the main clothing item being sold and read every piece of text visible.\n" +
            "- description: ONLY the garment in dense English for a text-to-image prompt: what it is, color(s), pattern, silhouette and fit, length, material appearance, and notable details such as collar shape, pockets, buttons, zippers, and logos/text printed on the garment itself. Ignore shop UI, background, and any model.\n" +
            "- nameJa: a short natural Japanese product name.\n" +
            "- category: outer (jackets/coats), tops, bottoms, shoes, onepiece, accessory, or other.\n" +
            "- brand: the brand name if readable, otherwise empty string.\n" +
            "- sizeLabel: the listed size if readable (e.g. M, L, 48, 27.5cm), otherwise empty string.\n" +
            "- priceYen: the listed price in yen as an integer if readable, otherwise null.\n" +
            "- dimensionsText: garment measurements ONLY if a size chart or measurements are actually visible in the screenshot, as compact Japanese text (e.g. \"着丈72cm / 身幅58.5cm\"). If no measurements are visible, empty string. Never estimate.\n" +
            "- fitNote: English fit description derived from those visible measurements, or empty string when there are none.\n" +
            "- searchQuery: a Japanese web search query to find this exact product's size chart, built only from identifiable text (brand + product name + size). If the brand/product cannot be identified from the screenshot, empty string.",
          {
            schema: z.object({
              description: z.string(),
              nameJa: z.string(),
              category: categoryEnum,
              brand: z.string(),
              sizeLabel: z.string(),
              priceYen: z.number().int().nullable(),
              dimensionsText: z.string(),
              fitNote: z.string(),
              searchQuery: z.string(),
            }),
            images: [{ dataBase64: args.image.dataBase64, mimeType: mime, caption: "clothing screenshot" }],
            timeout_secs: 90,
          },
        );
      } catch {
        await ctx.blobs.delete(key).catch(() => undefined);
        throw new Error("服の解析に失敗したよ。服が大きく写ったスクショでもう一度試してね");
      }
      const db = ctx.db<typeof schema>();
      const hasDimensions = analyzed.dimensionsText.trim().length > 0;
      const [inserted] = await db
        .insert(schema.items)
        .values({
          name: analyzed.nameJa.trim(),
          category: args.categoryHint ?? analyzed.category,
          sourceBlobKey: key,
          garmentDesc: analyzed.description.trim(),
          brand: analyzed.brand.trim(),
          sizeLabel: analyzed.sizeLabel.trim(),
          priceYen: analyzed.priceYen,
          dimensionsText: analyzed.dimensionsText.trim(),
          fitNote: analyzed.fitNote.trim(),
          searchQuery: analyzed.searchQuery.trim(),
          infoStatus: hasDimensions ? "from_screenshot" : "unknown",
        })
        .returning();
      if (!inserted) throw new Error("アイテムの保存に失敗したよ");
      // Screenshot had no measurements: search the web for the size chart.
      let item = inserted;
      if (!hasDimensions && analyzed.searchQuery.trim()) {
        item = await searchDimensions(ctx, inserted, analyzed.searchQuery.trim());
      }
      ctx.invalidateQueries();
      return { item: await itemToOut(ctx, item) };
    },
  }),

  searchItemDimensions: defineAction({
    description:
      "Web-searches for an item's product size chart and stores the measurements found, with source links. Marks the item not_found when nothing reliable is found.",
    request: z.object({
      id: z.number().int().positive(),
      query: z.string().max(300).optional(),
    }),
    response: z.object({ item: itemOut }),
    async handler(ctx, args) {
      const item = await loadItem(ctx, args.id);
      if (!item) throw new Error("アイテムが見つからなかったよ");
      const query =
        args.query?.trim() ||
        item.searchQuery.trim() ||
        [item.brand, item.name, item.sizeLabel].filter(Boolean).join(" ").trim();
      if (!query) {
        throw new Error("検索ワードが空だよ。ブランド名や商品名を入れてから検索してね");
      }
      const updated = await searchDimensions(ctx, item, query);
      ctx.invalidateQueries();
      return { item: await itemToOut(ctx, updated) };
    },
  }),

  updateItem: defineAction({
    description:
      "Updates a wardrobe item's name, brand, price, size, memo, status, favorite flag, category, garment description, measurements, or search query.",
    request: z.object({
      id: z.number().int().positive(),
      name: z.string().max(200).optional(),
      priceYen: z.number().int().min(0).max(100_000_000).nullable().optional(),
      sizeLabel: z.string().max(50).optional(),
      memo: z.string().max(1000).optional(),
      status: z.enum(["considering", "bought", "passed"]).optional(),
      favorite: z.boolean().optional(),
      category: categoryEnum.optional(),
      garmentDesc: z.string().max(3000).optional(),
      brand: z.string().max(200).optional(),
      dimensionsText: z.string().max(1000).optional(),
      fitNote: z.string().max(1000).optional(),
      searchQuery: z.string().max(300).optional(),
      dimensionSourceUrl: z.string().max(1000).optional(),
    }),
    response: z.object({ item: itemOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const set: Partial<ItemRow> = {};
      if (args.name !== undefined) set.name = args.name;
      if (args.priceYen !== undefined) set.priceYen = args.priceYen;
      if (args.sizeLabel !== undefined) set.sizeLabel = args.sizeLabel;
      if (args.memo !== undefined) set.memo = args.memo;
      if (args.status !== undefined) set.status = args.status;
      if (args.favorite !== undefined) set.favorite = args.favorite ? 1 : 0;
      if (args.category !== undefined) set.category = args.category;
      if (args.garmentDesc !== undefined) set.garmentDesc = args.garmentDesc;
      if (args.brand !== undefined) set.brand = args.brand;
      if (args.dimensionsText !== undefined) {
        set.dimensionsText = args.dimensionsText;
        set.infoStatus = args.dimensionsText.trim() ? "manual" : "unknown";
      }
      if (args.fitNote !== undefined) set.fitNote = args.fitNote;
      if (args.searchQuery !== undefined) set.searchQuery = args.searchQuery;
      if (args.dimensionSourceUrl !== undefined) {
        set.dimensionSourceUrl = args.dimensionSourceUrl.trim();
      }
      const [updated] = await db
        .update(schema.items)
        .set(set)
        .where(eq(schema.items.id, args.id))
        .returning();
      if (!updated) throw new Error("アイテムが見つからなかったよ");
      ctx.invalidateQueries();
      return { item: await itemToOut(ctx, updated) };
    },
  }),

  setSelection: defineAction({
    description:
      "Sets which wardrobe item is equipped in each dress-up slot (outer/tops/bottoms/shoes); null means the default black item for that slot.",
    request: selectionOut,
    response: z.object({ selection: selectionOut }),
    async handler(ctx, args) {
      const slots: [Slot, number | null][] = [
        ["outer", args.outerId],
        ["tops", args.topsId],
        ["bottoms", args.bottomsId],
        ["shoes", args.shoesId],
      ];
      for (const [slot, id] of slots) {
        if (id === null) continue;
        const item = await loadItem(ctx, id);
        if (!item) throw new Error("選んだアイテムが見つからなかったよ");
        if (item.category !== slot) {
          throw new Error("そのアイテムはこのスロットには着せられないよ");
        }
      }
      const db = ctx.db<typeof schema>();
      await db
        .insert(schema.outfitState)
        .values({ id: 1, ...args })
        .onConflictDoUpdate({ target: schema.outfitState.id, set: args });
      ctx.invalidateQueries();
      return { selection: args };
    },
  }),

  requestRenderGeneration: defineAction({
    description:
      "Creates (or reuses) an outfit render for a slot selection plus the selected hairstyle, and starts asynchronous 12-direction (30-degree steps) generation using the saved avatar (filling its missing directions first, then queueing the outfit) or the user's photos, plus garment screenshots and full measurements as references; an existing render only generates its missing directions, forceNew regenerates from scratch.",
    request: z.object({
      selection: selectionOut,
      forceNew: z.boolean().optional(),
    }),
    response: z.object({ render: renderOut, job: jobOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const profile = await loadProfile(ctx);
      if (!profile) throw new Error("先に自分の写真を登録してね");
      await db
        .insert(schema.outfitState)
        .values({ id: 1, ...args.selection })
        .onConflictDoUpdate({ target: schema.outfitState.id, set: args.selection });
      let render: RenderRow | undefined;
      if (!args.forceNew) {
        const existing = await db
          .select()
          .from(schema.renders)
          .orderBy(desc(schema.renders.id));
        render = existing.find(
          (r) =>
            r.outerId === args.selection.outerId &&
            r.topsId === args.selection.topsId &&
            r.bottomsId === args.selection.bottomsId &&
            r.shoesId === args.selection.shoesId &&
            r.hairstyle === effectiveHairstyle(profile) &&
            (r.baseAvatarSavedAt?.getTime() ?? null) ===
              (hasSavedAvatar(profile) ? (profile.savedAvatarAt?.getTime() ?? null) : null),
        );
      }
      if (!render) {
        const [inserted] = await db
          .insert(schema.renders)
          .values({
            ...args.selection,
            hairstyle: effectiveHairstyle(profile),
            baseAvatarSavedAt: hasSavedAvatar(profile) ? profile.savedAvatarAt : null,
          })
          .returning();
        if (!inserted) throw new Error("コーデの作成に失敗したよ");
        render = inserted;
      }
      // A reused render only generates its missing directions (an older
      // 4-direction render fills up to 12 without remaking its 4); a new
      // render generates all 12. A complete render without forceNew is
      // returned as-is with its latest job.
      const angles = missingAngles(renderViewKeys(render));
      if (angles.length === 0) {
        const jobs = await db
          .select()
          .from(schema.generationJobs)
          .orderBy(desc(schema.generationJobs.id));
        const latest = jobs.find((j) => j.kind === "render" && j.renderId === render.id);
        if (latest) {
          ctx.invalidateQueries();
          return { render: await renderToOut(ctx, render), job: jobToOut(latest) };
        }
      }
      const equipped = await equippedFromSelection(ctx, render);
      const job = await createRenderJob(
        ctx,
        profile,
        equipped,
        angles.length > 0 ? angles : ALL_ANGLES,
        render.id,
      );
      ctx.invalidateQueries();
      return { render: await renderToOut(ctx, render), job: jobToOut(job) };
    },
  }),

  deleteRender: defineAction({
    description: "Deletes a generated outfit render and its view images.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.renders).where(eq(schema.renders.id, args.id));
      const render = rows[0];
      if (!render) return { ok: true };
      await db.delete(schema.renders).where(eq(schema.renders.id, args.id));
      for (const key of Object.values(renderViewKeys(render))) {
        if (key) await ctx.blobs.delete(key).catch(() => undefined);
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  requestTryOn: defineAction({
    description:
      "Starts asynchronous generation of a single front-view try-on image for one item (other slots filled with the default black outfit), using the user's photos and the garment screenshot as references; the result is saved on the item.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ job: jobOut }),
    async handler(ctx, args) {
      const profile = await loadProfile(ctx);
      if (!profile) throw new Error("先に自分の写真を登録してね");
      const item = await loadItem(ctx, args.id);
      if (!item) throw new Error("アイテムが見つからなかったよ");
      if (!item.garmentDesc.trim()) throw new Error("服の説明が空だよ。説明を入れてから生成してね");
      const equipped: Partial<Record<Slot, ItemRow | null>> =
        item.category === "outer" || item.category === "tops" ||
        item.category === "bottoms" || item.category === "shoes"
          ? { [item.category]: item }
          : { tops: item };
      const job = await createGenerationJob(ctx, "tryon", profile, equipped, ["front"], {
        itemId: item.id,
      });
      ctx.invalidateQueries();
      return { job: jobToOut(job) };
    },
  }),

  deleteItem: defineAction({
    description: "Deletes a wardrobe item and its stored images, clearing it from slots and renders.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const item = await loadItem(ctx, args.id);
      if (!item) return { ok: true };
      await db.delete(schema.items).where(eq(schema.items.id, args.id));
      const stateRows = await db
        .select()
        .from(schema.outfitState)
        .where(eq(schema.outfitState.id, 1));
      const state = stateRows[0];
      if (state) {
        await db
          .update(schema.outfitState)
          .set({
            outerId: state.outerId === args.id ? null : state.outerId,
            topsId: state.topsId === args.id ? null : state.topsId,
            bottomsId: state.bottomsId === args.id ? null : state.bottomsId,
            shoesId: state.shoesId === args.id ? null : state.shoesId,
          })
          .where(eq(schema.outfitState.id, 1));
      }
      await db.update(schema.renders).set({ outerId: null }).where(eq(schema.renders.outerId, args.id));
      await db.update(schema.renders).set({ topsId: null }).where(eq(schema.renders.topsId, args.id));
      await db.update(schema.renders).set({ bottomsId: null }).where(eq(schema.renders.bottomsId, args.id));
      await db.update(schema.renders).set({ shoesId: null }).where(eq(schema.renders.shoesId, args.id));
      await ctx.blobs.delete(item.sourceBlobKey).catch(() => undefined);
      if (item.resultBlobKey) {
        await ctx.blobs.delete(item.resultBlobKey).catch(() => undefined);
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
