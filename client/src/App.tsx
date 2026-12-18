import { exteriorMask, subjectBounds } from "./frame";
import {
useEffect,
useRef,
useState,
type ChangeEvent,
type PointerEvent as ReactPointerEvent,
type ReactNode,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
Camera,
Check,
ChevronRight,
ExternalLink,
Footprints,
Gem,
Glasses,
ImagePlus,
Layers,
Loader2,
Lock,
LockOpen,
MoveHorizontal,
Plus,
RefreshCw,
RotateCcw,
RotateCw,
Ruler,
ScanFace,
Search,
Shirt,
ShoppingBag,
Sparkles,
Star,
SlidersHorizontal,
Trash2,
User,
X,
ZoomIn,
} from "lucide-react";
import { SafeAreaTopScrim, fileToBase64, setFailureNoticeText } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
// Liquid Glass UI (bilalgursen/liquid-glass, MIT) — components copied
// verbatim under components/liquid-glass/; only props and className are
// customized here. GlassLens puts the travelling glass lens on our own
// tab/radio markup. RangeSlider (skeleton adjustments) additionally
// needs @ui-sdk/core + @ui-sdk/react (beta, user-approved).
import { RangeSlider } from "./components/liquid-glass/controls/RangeSlider";
import { GlassActionButton } from "./components/liquid-glass/glass-action-button";
import { GlassCard } from "./components/liquid-glass/glass-card";
import { GlassLens } from "./components/liquid-glass/glass-lens";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Profile = NonNullable<State["profile"]>;
type Item = State["items"][number];
type Selection = State["selection"];
type Status = Item["status"];
type Slot =
  | "outer" | "tops" | "bottoms" | "shoes"
  | "bag" | "necklace" | "cap" | "eyewear";
type Angle =
  | "front" | "deg30" | "deg60" | "right" | "deg120" | "deg150"
  | "back" | "deg210" | "deg240" | "left" | "deg300" | "deg330";
type Views = Profile["avatarViews"];
type Job = State["jobs"][number];
type HairstyleRef = State["hairstyleRefs"][number];

type HairstyleId = NonNullable<Parameters<typeof api.updateProfile>[0]["hairstyle"]>;

const HAIRSTYLES: { id: HairstyleId; label: string }[] = [
  { id: "keep", label: "今の髪型" },
  { id: "center-part", label: "センターパート" },
  { id: "mash", label: "マッシュ" },
  { id: "short", label: "ショート" },
  { id: "up-bang", label: "アップバング" },
  { id: "two-block", label: "ツーブロック" },
  { id: "wolf", label: "ウルフ" },
  { id: "perm", label: "パーマ" },
  { id: "long", label: "ロング" },
  { id: "buzz", label: "バズカット" },
  { id: "custom", label: "カスタム" },
  { id: "photo", label: "写真から髪型" },
];

const SKELETONS: { id: Profile["skeletonType"]; label: string; desc: string }[] = [
  { id: "wave", label: "ウェーブ", desc: "華奢で柔らかい体つき・なで肩・首長め" },
  { id: "straight", label: "ストレート", desc: "厚みのある立体的な体つき・首短め" },
  { id: "natural", label: "ナチュラル", desc: "骨感のあるフレーム・肩幅広め・関節が目立つ" },
];

function hairstyleLabel(id: string, refName?: string | null): string {
  if (id === "photo") return refName?.trim() || "写真の髪型";
  return HAIRSTYLES.find((h) => h.id === id)?.label ?? id;
}

setFailureNoticeText((_error, message) =>
  /[^\x00-\x7F]/.test(message) ? undefined : "うまくいかなかったよ。もう一度試してね",
);

const STATUS_LABEL: Record<Status, string> = {
  considering: "検討中",
  bought: "買った",
  passed: "見送り",
};

const CATEGORY_LABEL: Record<Item["category"], string> = {
  tops: "トップス",
  bottoms: "ボトムス",
  outer: "アウター",
  shoes: "シューズ",
  bag: "バッグ",
  necklace: "ネックレス",
  cap: "キャップ",
  eyewear: "アイウェア",
  onepiece: "ワンピース",
  accessory: "その他小物",
  other: "その他",
};

// Clothing slots fall back to the black base outfit; accessory slots
// (group "accessory") fall back to wearing nothing.
const SLOTS: {
  slot: Slot;
  label: string;
  defaultLabel: string;
  key: keyof Selection;
  group: "clothes" | "accessory";
}[] = [
  { slot: "outer", label: "アウター", defaultLabel: "なし", key: "outerId", group: "clothes" },
  { slot: "tops", label: "トップス", defaultLabel: "黒Tシャツ", key: "topsId", group: "clothes" },
  { slot: "bottoms", label: "ボトムス", defaultLabel: "黒デニム", key: "bottomsId", group: "clothes" },
  { slot: "shoes", label: "シューズ", defaultLabel: "黒シューズ", key: "shoesId", group: "clothes" },
  { slot: "bag", label: "バッグ", defaultLabel: "なし", key: "bagId", group: "accessory" },
  { slot: "necklace", label: "ネックレス", defaultLabel: "なし", key: "necklaceId", group: "accessory" },
  { slot: "cap", label: "キャップ", defaultLabel: "なし", key: "capId", group: "accessory" },
  { slot: "eyewear", label: "アイウェア", defaultLabel: "なし", key: "eyewearId", group: "accessory" },
];

function isAccessorySlot(slot: Slot): boolean {
  return SLOTS.find((s) => s.slot === slot)?.group === "accessory";
}

// Lucide has no baseball-cap icon; draw one in the same stroke style.
function SlotIcon({ slot, size = 20 }: { slot: Slot; size?: number }) {
  switch (slot) {
    case "shoes":
      return <Footprints size={size} aria-hidden />;
    case "outer":
      return <Layers size={size} aria-hidden />;
    case "bag":
      return <ShoppingBag size={size} aria-hidden />;
    case "necklace":
      return <Gem size={size} aria-hidden />;
    case "eyewear":
      return <Glasses size={size} aria-hidden />;
    case "cap":
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M4 16a8 8 0 0 1 16 0" />
          <path d="M2 16h20" />
          <path d="M12 8v8" />
        </svg>
      );
    default:
      return <Shirt size={size} aria-hidden />;
  }
}

// 12-direction turntable at 30-degree steps.
const ANGLES: { angle: Angle; label: string; deg: number }[] = [
  { angle: "front", label: "正面", deg: 0 },
  { angle: "deg30", label: "右斜め前", deg: 30 },
  { angle: "deg60", label: "右側面寄り", deg: 60 },
  { angle: "right", label: "右側面", deg: 90 },
  { angle: "deg120", label: "右斜め後ろ", deg: 120 },
  { angle: "deg150", label: "背面・右寄り", deg: 150 },
  { angle: "back", label: "背面", deg: 180 },
  { angle: "deg210", label: "背面・左寄り", deg: 210 },
  { angle: "deg240", label: "左斜め後ろ", deg: 240 },
  { angle: "left", label: "左側面", deg: 270 },
  { angle: "deg300", label: "左側面寄り", deg: 300 },
  { angle: "deg330", label: "左斜め前", deg: 330 },
];
const CARDINAL_ANGLES = ANGLES.filter(({ deg }) => deg % 90 === 0);
const EMPTY_VIEWS: Views = {
  front: null, deg30: null, deg60: null, right: null, deg120: null,
  deg150: null, back: null, deg210: null, deg240: null, left: null,
  deg300: null, deg330: null,
};

function yen(price: number | null): string | null {
  return price == null ? null : `¥${price.toLocaleString("ja-JP")}`;
}

function errText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return /[^\x00-\x7F]/.test(message) ? message : "うまくいかなかったよ。もう一度試してね";
}

function sameSelection(a: Selection, b: Selection): boolean {
  return SLOTS.every(({ key }) => a[key] === b[key]);
}

function isDefaultSelection(s: Selection): boolean {
  return SLOTS.every(({ key }) => s[key] === null);
}

function missingAngles(views: Views): Angle[] {
  return ANGLES.filter(({ angle }) => !views[angle]).map(({ angle }) => angle);
}

// Downscale to a max-1280px JPEG so uploads stay small and any format the
// browser can decode (HEIC included) becomes JPEG for the server. The
// server only accepts JPEG/PNG, so a raw HEIC/WebP must never slip
// through: createImageBitmap rejects some formats Safari's <img> decodes
// fine (HEIC photos), so fall back to an <img> decode before giving up.
async function prepareImage(file: File): Promise<{ dataBase64: string; mimeType: string }> {
  const toJpeg = async (source: CanvasImageSource, width: number, height: number) => {
    const scale = Math.min(1, 1280 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) throw new Error("no 2d context");
    ctx2d.drawImage(source, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.87),
    );
    if (!blob) throw new Error("toBlob failed");
    return fileToBase64(blob);
  };
  try {
    const bitmap = await createImageBitmap(file);
    try {
      return await toJpeg(bitmap, bitmap.width, bitmap.height);
    } finally {
      bitmap.close();
    }
  } catch {
    // fall through to <img> decode
  }
  try {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return await toJpeg(img, img.naturalWidth, img.naturalHeight);
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    if (file.type === "image/jpeg" || file.type === "image/png") {
      return fileToBase64(file);
    }
    throw new Error("この画像は読み込めなかったよ。スクリーンショット（PNG）かJPEGの画像で試してね");
  }
}

export function App() {
  const queryClient = useQueryClient();
  const state = useQuery({
    queryKey: ["state"],
    queryFn: () => api.getState({}),
  });
  const jobSignature = JSON.stringify(state.data?.jobs);
  const tracking = state.data?.jobs.some(j => j.status === "pending" || j.status === "queued");
  useEffect(() => {
    if (!tracking) return;
    let checking = false;
    const timer = window.setInterval(async () => {
      if (checking || document.hidden) return;
      checking = true;
      try {
        const response = await api.getProgress({});
        if (JSON.stringify(response.jobs) !== jobSignature) {
          await queryClient.invalidateQueries({queryKey:["state"]});
        }
      } catch {
        // A transient connection failure should not stop future polls.
      } finally { checking = false; }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [tracking, jobSignature, queryClient]);
  const [historyId, setHistoryId] = useState<number | null>(null);
  const [viewerVersion, resetViewer] = useState(0);
  useEffect(() => {
    if (!tracking) return;
    const refresh = () => {
      if (!document.hidden) void queryClient.invalidateQueries({queryKey:["state"]});
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [tracking, queryClient]);

  const [tab, setTab] = useState<"dress" | "custom">("dress");
  const [sheet, setSheet] = useState<Slot | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [wardrobeTab, setWardrobeTab] = useState<"all" | Slot | "other">("all");
  const [dressSubTab, setDressSubTab] = useState<"wardrobe" | "history">("wardrobe");

  const [dismissedJobId, setDismissedJobId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [confirmDeleteRender, setConfirmDeleteRender] = useState<number | null>(null);
  const [dismissedPreviewKey, setDismissedPreviewKey] = useState("");
  // True while a GlassActionButton generation started from this screen
  // is still running, so the button stays enabled-looking (its own
  // pending state) instead of being dimmed by the busy lock.
  const [ownActionPending, setOwnActionPending] = useState(false);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });

  const profile = state.data?.profile ?? null;
  const items = state.data?.items ?? [];
  const renders = state.data?.renders ?? [];
  const selection: Selection = state.data?.selection ?? {
    outerId: null, topsId: null, bottomsId: null, shoesId: null,
    bagId: null, necklaceId: null, capId: null, eyewearId: null,
  };
  const hasAvatarBase = Boolean(profile?.appearanceDesc?.trim());
  const detailItem = items.find((i) => i.id === detailId) ?? null;
  const equipped = (slot: Slot): Item | null => {
    const id = selection[SLOTS.find((s) => s.slot === slot)?.key ?? "topsId"];
    return items.find((i) => i.id === id) ?? null;
  };
  const jobs = state.data?.jobs ?? [];
  const pendingJob =
    jobs.find((j) => j.status === "pending") ??
    jobs.find((j) => j.status === "queued") ??
    null;
  const queuedJob = jobs.find((j) => j.status === "queued") ?? null;
  const latestFailedJob = jobs[0]?.status === "failed" && jobs[0].id !== dismissedJobId
    ? jobs[0] : null;
  const hasSavedAvatar = Boolean(
    profile && ANGLES.some(({ angle }) => profile.savedAvatarViews[angle]),
  );
  const savedMissing = profile ? missingAngles(profile.savedAvatarViews) : [];
  const history = renders.find(r => r.id === historyId);
  const historyAvailable = history && SLOTS.every(({slot,key}) =>
    history[key] === null || items.some(i => i.id === history[key] && i.category === slot));
  const matchedRender =
    renders.find(
      (r) =>
        r.current && sameSelection(r, selection),
    ) ?? null;
  const defaultSelection = isDefaultSelection(selection);
  const stageViews: Views = history ? history.views : matchedRender
    ? matchedRender.views
    : hasSavedAvatar && profile
      ? profile.savedAvatarViews
      : (profile?.avatarViews ?? EMPTY_VIEWS);
  // Ghost word behind the stage subject: the most prominent equipped
  // piece's brand (or name), falling back to TRY ON.
  const ghostWord = (() => {
    for (const { slot } of SLOTS) {
      const item = equipped(slot);
      const word = item?.brand.trim() || item?.name.trim();
      if (word) return word;
    }
    return "TRY ON";
  })();
  const avatarViews: Views = profile?.avatarViews ?? EMPTY_VIEWS;
  const avatarMissing = missingAngles(avatarViews);
  const currentIsSaved =
    hasSavedAvatar &&
    profile != null &&
    ANGLES.every(
      ({ angle }) => profile.avatarViews[angle] === profile.savedAvatarViews[angle],
    );
  const stageMissing = missingAngles(stageViews);
  const needsOutfitGenerate = hasAvatarBase && !defaultSelection && !matchedRender;
  const outfitPartial = Boolean(matchedRender) && stageMissing.length > 0;
  const avatarPartial = avatarMissing.length > 0 && avatarMissing.length < 12;
  const variations = state.data?.variations ?? [];
  const hairstyleRefs = state.data?.hairstyleRefs ?? [];
  const settingsChanged = Boolean(
    hasSavedAvatar &&
      profile &&
      (profile.hairstyle !== profile.savedHairstyle ||
        (profile.hairstyle === "custom" &&
          profile.hairstyleCustom.trim() !== profile.savedHairstyleCustom.trim()) ||
        (profile.hairstyle === "photo" &&
          profile.hairstyleRefId !== profile.savedHairstyleRefId) ||
        profile.skeletonType !== profile.savedSkeletonType ||
        profile.shoulderWidth !== profile.savedShoulderWidth ||
        profile.neckLength !== profile.savedNeckLength ||
        profile.legLength !== profile.savedLegLength),
  );
  const matchingVariation =
    (profile &&
      variations.find(
        (v) =>
          v.hairstyle === profile.hairstyle &&
          (profile.hairstyle !== "custom" ||
            v.hairstyleCustom.trim() === profile.hairstyleCustom.trim()) &&
          v.hairstyleRefId ===
            (profile.hairstyle === "photo" ? profile.hairstyleRefId : null) &&
          v.skeletonType === profile.skeletonType &&
          v.shoulderWidth === profile.shoulderWidth &&
          v.neckLength === profile.neckLength &&
          v.legLength === profile.legLength,
      )) ||
    null;
  const variationJob =
    jobs.find(j => j.kind === "variation" && j.variationId === matchingVariation?.id && j.status === "pending") ?? null;
  const previewVariation =
    settingsChanged &&
    matchingVariation?.views.front &&
    dismissedPreviewKey !==
      `${matchingVariation.id}-${profile?.hairstyle}-${profile?.hairstyleRefId}-${profile?.skeletonType}-${profile?.shoulderWidth}-${profile?.neckLength}-${profile?.legLength}`
      ? matchingVariation
      : null;
  const cachedVariations = variations.filter(
    (v) =>
      v.complete &&
      profile &&
      !(
        v.hairstyle === profile.savedHairstyle &&
        (v.hairstyle !== "custom" || v.hairstyleCustom.trim() === profile.savedHairstyleCustom.trim()) &&
        v.hairstyleRefId ===
          (profile.savedHairstyle === "photo" ? profile.savedHairstyleRefId : null) &&
        v.skeletonType === profile.savedSkeletonType &&
        v.shoulderWidth === profile.savedShoulderWidth &&
        v.neckLength === profile.savedNeckLength &&
        v.legLength === profile.savedLegLength
      ),
  );

  const setSelection = useMutation({
    mutationFn: (next: Selection) => api.setSelection(next),
    onSuccess: () => {
      setError("");
      invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const equip = (slot: Slot, itemId: number | null) => {
    const key = SLOTS.find((s) => s.slot === slot)?.key;
    if (!key) return;
    setHistoryId(null);
    setNotice("");
    setSelection.mutate({ ...selection, [key]: itemId });
  };

  // Generation runs asynchronously with the registered photos as identity
  // references; views appear one by one as the job saves them (polled).
  const requestOutfit = useMutation({
    mutationFn: (forceNew: boolean) =>
      api.requestRenderGeneration({ selection, forceNew }),
    onSuccess: () => {
      setError("");
      setHistoryId(null);
      resetViewer(v => v + 1);
      setNotice("");
      invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const requestAvatar = useMutation({
    mutationFn: () => api.requestAvatarGeneration({}),
    onSuccess: () => {
      setError("");
      resetViewer(v => v + 1);
      setNotice("");
      invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const requestSavedFill = useMutation({
    mutationFn: () => api.requestSavedAvatarFill({}),
    onSuccess: () => {
      setError("");
      setNotice("");
      invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const requestVariation = useMutation({
    mutationFn: () => api.requestAvatarVariation({}),
    onSuccess: (data) => {
      setError("");
      setDismissedPreviewKey("");
      setNotice(data.cached ? "保存済みのプレビューを確認してください" : "");
      invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const confirmVariation = useMutation({
    mutationFn: (variationId: number) => api.confirmVariation({ variationId }),
    onSuccess: (data) => {
      setError("");
      setNotice(data.profile.appliedVariationId ? "" : "保存アバターに反映しました");
      invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const cancelJob = useMutation({
    mutationFn: (jobId: number) => api.cancelGenerationJob({ jobId }),
    onSuccess: () => { setNotice(""); return invalidate(); },
    onError: (e) => setError(errText(e)),
  });

  const updateProfilePatch = useMutation({
    mutationFn: (patch: Parameters<typeof api.updateProfile>[0]) =>
      api.updateProfile(patch),
    onSuccess: () => {
      setError("");
      invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const saveAvatar = useMutation({
    mutationFn: () => api.saveAvatar({}),
    onSuccess: () => {
      setError("");
      setNotice("アバターを保存したよ。試着ではこの顔・体型のまま服だけ着せ替えるね");
      invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const removeSavedAvatar = useMutation({
    mutationFn: () => api.removeSavedAvatar({}),
    onSuccess: () => {
      setError("");
      setNotice("保存を解除したよ。試着は写真参照の生成に戻るね");
      invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const deleteRender = useMutation({
    mutationFn: (id: number) => api.deleteRender({ id }),
    onSuccess: (_data, id) => {
      setConfirmDeleteRender(null);
      if (id === historyId) setHistoryId(null);
      invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const requestHistoryRegen = useMutation({
    mutationFn: (sel: Selection) =>
      api.requestRenderGeneration({ selection: sel, forceNew: true }),
    onSuccess: () => {
      setError("");
      setHistoryId(null);
      resetViewer((v) => v + 1);
      invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const busy =
    Boolean(pendingJob) || requestOutfit.isPending || requestAvatar.isPending ||
    requestSavedFill.isPending || requestVariation.isPending || confirmVariation.isPending ||
    saveAvatar.isPending || removeSavedAvatar.isPending || updateProfilePatch.isPending;
  const progress = pendingJob
    ? pendingJob.kind === "tryon"
      ? "試着画像を生成中…写真を参照してるよ"
      : pendingJob.status === "queued"
        ? "アバターの方向補完が終わったらコーデを生成するよ"
        : pendingJob.kind === "variation"
          ? `顔ロック変換中…${pendingJob.savedAngles.length}/${pendingJob.expectedCount}方向完了（正面から順に表示されるよ）`
          : pendingJob.kind === "saved-avatar"
          ? `アバター方向補完中…${pendingJob.savedAngles.length}/${pendingJob.expectedCount}方向完了${queuedJob ? "（終わったらコーデ12方向へ）" : ""}`
          : `生成中…${pendingJob.savedAngles.length}/${pendingJob.expectedCount}方向完了（数分かかるよ）`
    : "";
  // Generation jobs run for minutes on the server; the glass action
  // button stays pending until the job it started actually finishes,
  // so its label morphs 生成中 → 完了 on the button itself.
  const waitForJob = async (jobId: number): Promise<void> => {
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      const snapshot = await api.getProgress({});
      const job = snapshot.jobs.find((j) => j.id === jobId);
      if (!job) throw new Error("履歴から生成結果を確認してください");
      if (job.status === "done") return;
      if (job.status === "failed") {
        throw new Error(job.error || "生成に失敗したよ。もう一度試してね");
      }
    }
  };

  const visibleItems = items.filter((i) =>
    wardrobeTab === "all"
      ? true
      : wardrobeTab === "other"
        ? !SLOTS.some(({ slot }) => slot === i.category)
        : i.category === wardrobeTab,
  );

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-2 sm:px-6">
        <header className="py-3">
          <p className="metal-text font-display text-[22px] font-semibold tracking-[-0.01em]">
            TRY-ON&nbsp;ROOM
          </p>
          <p className="mt-0.5 text-[13px] text-[var(--dim)]">
            保存した顔のまま、髪型・体型・コーデを着せ替え
          </p>
          <div
            className="relative isolate mt-3 grid grid-cols-2 gap-1 rounded-full bg-black/[0.05] p-1 dark:bg-white/[0.08]"
            role="tablist"
            aria-label="画面切り替え"
            data-glass-host=""
          >
            <GlassLens value={tab} />
            <button
              type="button"
              role="tab"
              aria-selected={tab === "dress"}
              onClick={() => setTab("dress")}
              className={`relative flex h-10 items-center justify-center rounded-full text-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-[#3291FF] ${
                tab === "dress"
                  ? "font-semibold text-neutral-900 dark:text-white [[data-glass-traveling]_&]:text-neutral-500 dark:[[data-glass-traveling]_&]:text-neutral-400"
                  : "font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
              }`}
            >
              {tab === "dress" && (
                <span
                  aria-hidden
                  data-glass-highlight=""
                  className="absolute inset-0 rounded-full bg-white [[data-glass-moving]_&]:opacity-0 dark:bg-neutral-700"
                />
              )}
              <span className="relative z-20 flex items-center gap-1.5">
                <Shirt size={16} aria-hidden />
                着せ替え
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "custom"}
              onClick={() => setTab("custom")}
              className={`relative flex h-10 items-center justify-center rounded-full text-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-[#3291FF] ${
                tab === "custom"
                  ? "font-semibold text-neutral-900 dark:text-white [[data-glass-traveling]_&]:text-neutral-500 dark:[[data-glass-traveling]_&]:text-neutral-400"
                  : "font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
              }`}
            >
              {tab === "custom" && (
                <span
                  aria-hidden
                  data-glass-highlight=""
                  className="absolute inset-0 rounded-full bg-white [[data-glass-moving]_&]:opacity-0 dark:bg-neutral-700"
                />
              )}
              <span className="relative z-20 flex items-center gap-1.5">
                <SlidersHorizontal size={16} aria-hidden />
                アバターカスタム
                {hasSavedAvatar && <Lock size={13} aria-hidden />}
              </span>
            </button>
          </div>
        </header>

        {state.isPending ? (
          <div className="flex items-center justify-center gap-2 py-24 text-[var(--dim)]">
            <Loader2 size={20} className="animate-spin" aria-hidden />
            読み込み中…
          </div>
        ) : state.isError ? (
          <div className="py-24 text-center">
            <p className="text-[var(--dim)]">読み込めなかったよ。</p>
            <button
              type="button"
              onClick={() => state.refetch()}
              className="mt-4 rounded-[var(--radius)] metal-dark px-5 py-2 font-semibold text-[var(--on-accent)]"
            >
              もう一度読み込む
            </button>
          </div>
        ) : tab === "custom" ? (
          <div className="tab-in lg:grid lg:grid-cols-[460px_1fr] lg:items-start lg:gap-8">
            <section aria-label="アバターカスタム" className="lg:sticky lg:top-4">
              <Turntable
                views={avatarViews}
                resetVersion={viewerVersion}
                ghostWord="AVATAR"
                badge={
                  busy
                    ? progress
                    : currentIsSaved
                      ? "保存済みアバター（試着の土台）"
                      : hasSavedAvatar
                        ? "未保存のアバター（保存すると試着の土台が替わるよ）"
                        : avatarMissing.length > 0 && avatarMissing.length < 12
                          ? `回転用あと${avatarMissing.length}方向が未生成`
                          : null
                }
                heightLabel={
                  profile && (profile.heightCm || profile.weightKg)
                    ? [profile.heightCm ? `${profile.heightCm}cm` : null,
                       profile.weightKg ? `${profile.weightKg}kg` : null]
                        .filter(Boolean).join(" / ")
                    : null
                }
                emptyText="写真を登録して、下のボタンで全身アバターを生成してね"
                generating={busy}
                progress={
                  pendingJob && pendingJob.status === "pending"
                    ? { done: pendingJob.savedAngles.length, total: pendingJob.expectedCount }
                    : null
                }
              />

              {hasSavedAvatar && profile?.savedAvatarAt && (
                <p className="mt-4 flex items-center gap-1.5 text-sm font-semibold">
                  <Lock size={15} aria-hidden />
                  アバター保存済み
                  <span className="font-normal text-[var(--dim)]">
                    {new Date(profile.savedAvatarAt).toLocaleDateString("ja-JP")}保存・髪型：
                    {hairstyleLabel(profile.savedHairstyle, profile.savedHairstyleRefName)}
                  </span>
                </p>
              )}
              <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
                {hasSavedAvatar
                  ? "顔は保存済みで固定だよ。髪型・骨格を変えたら、保存した顔のまま変換して正面プレビューで確認→確定できるよ（残りの方向は背景で変換）。一度作った組み合わせはキャッシュされて、戻す時は即切り替えだよ。"
                  : "気に入ったアバターができたら保存してね。保存後は試着のたびに顔や体型を作り直さず、このアバターに服だけ着せ替えるようになるよ。"}
              </p>

              {latestFailedJob && !pendingJob && (
                <div className="mt-4 flex items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5">
                  <p role="alert" className="flex-1 text-sm font-semibold text-[var(--danger)]">
                    {latestFailedJob.error || "生成に失敗したよ。もう一度試してね"}
                  </p>
                  <button
                    type="button"
                    aria-label="失敗メッセージを閉じる"
                    onClick={() => setDismissedJobId(latestFailedJob.id)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--surface)]"
                  >
                    <X size={14} aria-hidden />
                  </button>
                </div>
              )}
              {error && (
                <p role="alert" className="mt-3 text-sm font-semibold text-[var(--danger)]">{error}</p>
              )}
              {notice && !busy && (
                <p className="mt-3 text-center text-sm font-semibold text-[var(--dim)]">{notice}</p>
              )}

              {hasSavedAvatar && settingsChanged && savedMissing.length === 0 && !previewVariation && (
                <div className="rise-in mt-6 rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <ScanFace size={17} aria-hidden />
                    髪型・体型が変わってるよ
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
                    {matchingVariation?.complete
                      ? "この組み合わせはキャッシュ済みだよ。再生成なしで正面プレビューから確定できるよ。"
                      : matchingVariation?.views.front
                        ? "正面プレビューがキャッシュにあるよ。残りの方向だけ背景で変換するよ。"
                        : "保存した顔はそのままに、髪型・体型だけ変換するよ。まず正面1枚を先に作ってプレビュー表示し、残り11方向は背景で変換するよ。確定するまで保存アバターは上書きされないよ。"}
                  </p>
                  <button
                    type="button"
                    onClick={() => requestVariation.mutate()}
                    disabled={busy || requestVariation.isPending}
                    className="metal-dark mt-3 flex w-full items-center justify-center gap-2 rounded-[var(--radius)] py-3.5 font-semibold disabled:opacity-50"
                  >
                    {variationJob ? (
                      <><Loader2 size={18} className="animate-spin" aria-hidden />顔ロック変換中…正面ができたら表示するよ</>
                    ) : matchingVariation?.complete ? (
                      <><Check size={18} aria-hidden />キャッシュから正面プレビューを見る（即時）</>
                    ) : (
                      <><Sparkles size={18} aria-hidden />保存した顔のまま変換（正面プレビュー先行）</>
                    )}
                  </button>
                </div>
              )}

              {previewVariation && profile && (
                <div className="rise-in mt-6 overflow-hidden rounded-[16px] border border-[var(--border)] bg-[var(--surface)]">
                  <div className="relative bg-[var(--stage)]">
                    <img
                      src={previewVariation.views.front ?? undefined}
                      alt="変換後の正面プレビュー（保存した顔のまま髪型・体型を変更）"
                      className="mx-auto h-80 w-full object-contain"
                    />
                    <span className="absolute left-3 top-3 flex items-center gap-1 rounded-[8px] bg-black/60 px-2.5 py-1 text-xs font-semibold text-white">
                      <ScanFace size={13} aria-hidden />
                      正面プレビュー・顔は保存済みのまま
                    </span>
                    <span className="absolute right-3 top-3 rounded-[8px] bg-black/60 px-2.5 py-1 text-xs font-semibold tabular-nums text-white">
                      {ANGLES.filter(({ angle }) => previewVariation.views[angle]).length}/12方向
                    </span>
                  </div>
                  <div className="p-4">
                    <p className="font-semibold">
                      {hairstyleLabel(previewVariation.hairstyle, previewVariation.hairstyleRefName)}・
                      {SKELETONS.find((sk) => sk.id === previewVariation.skeletonType)?.label ?? ""}
                      <span className="ml-2 text-sm font-normal text-[var(--dim)]">
                        {previewVariation.complete
                          ? "12方向そろったよ"
                          : variationJob
                            ? "残りの方向を背景で変換中だよ"
                            : "残りの方向は未変換だよ"}
                      </span>
                    </p>
                    <GenerationProgress
                      done={ANGLES.filter(({ angle }) => previewVariation.views[angle]).length}
                      total={12}
                      active={Boolean(variationJob)}
                    />
                    {!previewVariation.complete && !variationJob ? (
                      <button type="button" disabled={busy || savedMissing.length > 0}
                        onClick={() => requestVariation.mutate()}
                        className="metal-dark mt-3 w-full rounded-xl py-3 font-semibold disabled:opacity-50">
                        残りの方向を再開
                      </button>
                    ) : profile.appliedVariationId === previewVariation.id ? (
                      <p role="status" className="mt-3 text-sm">確定を受け付けました。12方向がそろうと保存版が切り替わります。</p>
                    ) : (
                    <button
                      type="button"
                      onClick={() => confirmVariation.mutate(previewVariation.id)}
                      disabled={confirmVariation.isPending || cancelJob.isPending || (busy && !variationJob)}
                      className="metal-dark mt-3 flex w-full items-center justify-center gap-2 rounded-[var(--radius)] py-3.5 font-semibold disabled:opacity-50"
                    >
                      <Check size={18} aria-hidden />
                      {previewVariation.complete
                        ? "この髪型・体型で確定する"
                        : "確定する（12方向がそろったら反映）"}
                    </button>
                    )}
                    <button
                      type="button"
                      disabled={confirmVariation.isPending || cancelJob.isPending}
                      onClick={() => {
                        if (variationJob) cancelJob.mutate(variationJob.id);
                        setDismissedPreviewKey(
                          `${previewVariation.id}-${profile.hairstyle}-${profile.hairstyleRefId}-${profile.skeletonType}-${profile.shoulderWidth}-${profile.neckLength}-${profile.legLength}`,
                        );
                      }}
                      className="mt-1 w-full py-2 text-sm font-semibold text-[var(--dim)]"
                    >
                      {variationJob ? "変換をキャンセル（保存アバターはそのまま）" : "閉じる（キャッシュに残るよ）"}
                    </button>
                  </div>
                </div>
              )}

              {cachedVariations.length > 0 && (
                <div className="mt-5">
                  <p className="text-sm font-semibold">
                    キャッシュ済みの髪型・体型
                    <span className="ml-2 text-xs font-normal text-[var(--dim)]">
                      再生成なしで即切り替え
                    </span>
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {cachedVariations.map((variation) => (
                      <button
                        key={variation.id}
                        type="button"
                        disabled={busy || confirmVariation.isPending}
                        onClick={() => confirmVariation.mutate(variation.id)}
                        className="metal flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold text-[#1d1d1f] disabled:opacity-50 dark:text-[#f5f5f7]"
                      >
                        <RefreshCw size={14} aria-hidden />
                        {hairstyleLabel(variation.hairstyle, variation.hairstyleRefName)}・
                        {SKELETONS.find((sk) => sk.id === variation.skeletonType)?.label ?? ""}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => saveAvatar.mutate()}
                disabled={busy || saveAvatar.isPending || !avatarViews.front || currentIsSaved}
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-[var(--radius)] metal-dark py-4 text-base font-semibold text-[var(--on-accent)] disabled:opacity-50"
              >
                <Lock size={18} aria-hidden />
                {currentIsSaved
                  ? "このアバターは保存済みだよ"
                  : hasSavedAvatar
                    ? "このアバターで保存し直す（黒T・黒デニム）"
                    : "このアバターを保存する（黒T・黒デニム）"}
              </button>
              {hasSavedAvatar && savedMissing.length > 0 && (
                <button
                  type="button"
                  onClick={() => requestSavedFill.mutate()}
                  disabled={busy}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] py-3.5 font-semibold disabled:opacity-50"
                >
                  <RotateCw size={18} aria-hidden />
                  保存アバターを12方向に拡張（残り{savedMissing.length}方向を追加生成）
                </button>
              )}
              <GlassActionButton
                material="tinted"
                size="lg"
                className="mt-2 w-full justify-center bg-white text-neutral-900 dark:bg-neutral-800 dark:text-white"
                disabled={(busy && !ownActionPending) || !hasAvatarBase || !profile?.photos.length}
                pendingLabel="生成中…12方向ぶん、数分かかるよ"
                successLabel="アバター生成できたよ"
                errorLabel="生成に失敗したよ。もう一度押してね"
                resetAfter={5000}
                onAction={async () => {
                  setOwnActionPending(true);
                  try {
                    const data = await requestAvatar.mutateAsync();
                    await waitForJob(data.job.id);
                  } finally {
                    setOwnActionPending(false);
                    invalidate();
                  }
                }}
                onActionError={(e) => setError(errText(e))}
              >
                {busy && !ownActionPending
                  ? progress || "生成中…"
                  : avatarMissing.length === 12
                    ? "黒T・黒デニムでアバター生成（12方向）"
                    : avatarPartial
                      ? "アバターを12方向で再生成"
                      : hasSavedAvatar
                        ? "顔から作り直す（写真参照・12方向）"
                        : "髪型・骨格を反映してアバター生成（12方向）"}
              </GlassActionButton>
              {pendingJob && (
                <button
                  type="button"
                  onClick={() => cancelJob.mutate(pendingJob.id)}
                  disabled={cancelJob.isPending}
                  className="mt-2 w-full py-1.5 text-sm font-semibold text-[var(--dim)] disabled:opacity-50"
                >
                  生成をキャンセル
                </button>
              )}
              {hasSavedAvatar && (
                <button
                  type="button"
                  onClick={() => removeSavedAvatar.mutate()}
                  disabled={busy || removeSavedAvatar.isPending}
                  className="mt-1 flex w-full items-center justify-center gap-1.5 py-1.5 text-sm font-semibold text-[var(--dim)] disabled:opacity-50"
                >
                  <LockOpen size={14} aria-hidden />
                  アバターの保存を解除する
                </button>
              )}
              <p className="mt-2 text-center text-xs leading-relaxed text-[var(--dim)]">
                髪型・体型の変更は保存した顔のまま変換するから、正面プレビューはすぐ見られるよ。「顔から作り直す」は登録写真{profile?.photos.length ?? 0}枚を直接参照する12方向生成で数分かかるよ。全方向とも同じ背景・同じ全身フレーミングに正規化して保存されるよ
              </p>
            </section>

            <div className="mt-8 lg:mt-0">
              {profile && (
                <>
                              <div className="mt-6">
              <p className="text-base font-semibold">
                髪型
                <span className="ml-2 text-xs font-normal text-[var(--dim)]">
                  選ぶと顔ロック変換の対象になるよ
                </span>
              </p>
              <div
                className="relative isolate mt-3 flex flex-wrap gap-2"
                role="radiogroup"
                aria-label="髪型を選ぶ"
                data-glass-host=""
              >
                <GlassLens value={profile.hairstyle} disabled={busy} />
                {HAIRSTYLES.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={profile.hairstyle === id}
                    disabled={busy}
                    onClick={() => {
                      if (id === "photo") {
                        const ref = hairstyleRefs.find(
                          (r) => r.id === profile.hairstyleRefId,
                        ) ?? hairstyleRefs[0];
                        if (ref) {
                          updateProfilePatch.mutate({
                            hairstyle: "photo",
                            hairstyleRefId: ref.id,
                          });
                        } else {
                          document
                            .getElementById("hairstyle-photo")
                            ?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }
                        return;
                      }
                      updateProfilePatch.mutate({ hairstyle: id });
                    }}
                    className={`relative flex h-9 items-center rounded-full px-3.5 text-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-[#3291FF] disabled:opacity-50 ${
                      profile.hairstyle === id
                        ? "font-semibold text-white dark:text-neutral-900 [[data-glass-traveling]_&]:text-[var(--dim)]"
                        : "border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"
                    }`}
                  >
                    {profile.hairstyle === id && (
                      <span
                        aria-hidden
                        data-glass-highlight=""
                        className="absolute inset-0 rounded-full bg-neutral-900 [[data-glass-moving]_&]:opacity-0 dark:bg-neutral-100"
                      />
                    )}
                    <span className="relative z-20">{label}</span>
                  </button>
                ))}
              </div>
              {profile.hairstyle === "custom" && (
                <input
                  aria-label="カスタム髪型（英語推奨）"
                  {...FIELDS.updateProfile.hairstyleCustom}
                  placeholder="例：silver ash center-part, medium length"
                  defaultValue={profile.hairstyleCustom}
                  disabled={busy}
                  onBlur={(e) =>
                    updateProfilePatch.mutate({ hairstyleCustom: e.target.value })
                  }
                  className="mt-2 w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-base outline-none focus:border-[var(--link)]"
                />
              )}
              <HairstyleRefPicker
                profile={profile}
                refs={hairstyleRefs}
                disabled={busy}
                onChanged={invalidate}
              />
            </div>
                  <div className="mt-8 border-t border-[var(--border)] pt-6">
                    <SkeletonControls
                      key={`${profile.skeletonType}-${profile.shoulderWidth}-${profile.neckLength}-${profile.legLength}`}
                      profile={profile}
                      disabled={busy}
                      onPatch={(patch) => updateProfilePatch.mutate(patch)}
                    />
                  </div>
                  <div className="mt-8 border-t border-[var(--border)] pt-6">
                    <p className="mb-4 flex items-center gap-1.5 text-base font-semibold">
                      <User size={17} aria-hidden />
                      プロフィール
                      {profile.photos.length > 0 && (
                        <span className="text-xs font-normal text-[var(--dim)]">
                          写真{profile.photos.length}枚
                        </span>
                      )}
                    </p>
                  </div>
                </>
              )}
              <ProfileForm
                key={`${profile?.photos.length ?? 0}-${profile?.photoUrl ?? "new"}`}
                generating={busy}
                profile={profile}
                onChanged={invalidate}
              />
            </div>
          </div>
        ) : !hasAvatarBase || !profile ? (
          <SetupHero onSetup={() => setTab("custom")} />
        ) : (
          <div className="tab-in lg:grid lg:grid-cols-[460px_1fr] lg:items-start lg:gap-8">
            <section aria-label="着せ替え" className="lg:sticky lg:top-4">
              <Turntable
                views={stageViews}
                resetVersion={viewerVersion}
                ghostWord={history ? "HISTORY" : ghostWord}
                badge={
                  history ? "履歴を表示中" : busy
                    ? progress
                    : needsOutfitGenerate
                      ? hasSavedAvatar
                        ? "選択中のコーデは未生成（今は保存済みアバター）"
                        : "選択中のコーデは未生成（今は基本アバター）"
                      : outfitPartial
                        ? `回転用あと${stageMissing.length}方向が未生成`
                        : defaultSelection && hasSavedAvatar && savedMissing.length > 0
                          ? `保存アバターあと${savedMissing.length}方向で12方向回転になるよ`
                          : defaultSelection && hasSavedAvatar
                            ? "保存済みアバター（黒T・黒デニム）"
                            : null
                }
                heightLabel={
                  !history && (profile.heightCm || profile.weightKg)
                    ? [profile.heightCm ? `${profile.heightCm}cm` : null,
                       profile.weightKg ? `${profile.weightKg}kg` : null]
                        .filter(Boolean).join(" / ")
                    : null
                }
                generating={busy}
                progress={
                  pendingJob && pendingJob.status === "pending"
                    ? { done: pendingJob.savedAngles.length, total: pendingJob.expectedCount }
                    : null
                }
              />

              {history && (
                <div className="mt-4 space-y-2 text-sm">
                  <p>履歴の画像を表示中です。下のスロットは現在の選択です。</p>
                  {historyAvailable && (
                    <button type="button" className="metal-dark w-full rounded-xl py-3" disabled={busy}
                      onClick={() => {
                        const {outerId, topsId, bottomsId, shoesId, bagId, necklaceId, capId, eyewearId} = history;
                        setSelection.mutate({outerId, topsId, bottomsId, shoesId, bagId, necklaceId, capId, eyewearId}, {onSuccess: () => setHistoryId(null)});
                      }}>この組み合わせを現在のアバターで試す</button>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2.5 font-semibold disabled:opacity-50"
                      disabled={busy || requestHistoryRegen.isPending || !historyAvailable}
                      onClick={() => {
                        const {outerId, topsId, bottomsId, shoesId, bagId, necklaceId, capId, eyewearId} = history;
                        requestHistoryRegen.mutate({outerId, topsId, bottomsId, shoesId, bagId, necklaceId, capId, eyewearId});
                      }}
                    >
                      この組み合わせで再生成
                    </button>
                    {confirmDeleteRender === history.id ? (
                      <>
                        <button type="button" className="flex-1 rounded-xl bg-[var(--danger)] py-2.5 font-semibold text-white"
                          onClick={() => deleteRender.mutate(history.id)}>削除する</button>
                        <button type="button" className="flex-1 rounded-xl border border-[var(--border)] py-2.5 font-semibold"
                          onClick={() => setConfirmDeleteRender(null)}>やめる</button>
                      </>
                    ) : (
                      <button type="button" className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2.5 font-semibold text-[var(--danger)]"
                        onClick={() => setConfirmDeleteRender(history.id)}>この履歴を削除</button>
                    )}
                  </div>
                  <button type="button" className="w-full py-2" onClick={() => setHistoryId(null)}>現在のコーデに戻る</button>
                </div>
              )}
              <div className="mt-6" role="group" aria-label="着せ替えスロット">
                {SLOTS.filter(({ group }) => group === "clothes").map(({ slot, label, defaultLabel }) => {
                  const item = equipped(slot);
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setSheet(slot)}
                      aria-label={`${label}を選ぶ（現在：${item?.name || defaultLabel}）`}
                      className="flex w-full items-center gap-3 border-t border-[var(--border)] py-3 text-left last:border-b"
                    >
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-[var(--surface-alt)] text-[var(--dim)]">
                        {item ? (
                          <img src={item.sourceUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <SlotIcon slot={slot} />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs text-[var(--dim)]">{label}</span>
                        <span
                          className={`block truncate text-base ${
                            item
                              ? "font-semibold underline decoration-2 underline-offset-4"
                              : "text-[var(--dim)]"
                          }`}
                        >
                          {item?.name || defaultLabel}
                        </span>
                      </span>
                      {item && (
                        <span className="shrink-0 rounded-[6px] metal-dark px-2 py-0.5 text-xs font-semibold text-[var(--on-accent)]">
                          着用中
                        </span>
                      )}
                      <ChevronRight size={18} className="shrink-0 text-[var(--dim)]" aria-hidden />
                    </button>
                  );
                })}
              </div>
              <div className="mt-5" role="group" aria-label="小物スロット">
                <p className="flex items-baseline gap-2 text-sm font-semibold">
                  小物
                  <span className="text-xs font-normal text-[var(--dim)]">選ばなければ「なし」になるよ</span>
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  {SLOTS.filter(({ group }) => group === "accessory").map(({ slot, label, defaultLabel }) => {
                    const item = equipped(slot);
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setSheet(slot)}
                        aria-label={`${label}を選ぶ（現在：${item?.name || defaultLabel}）`}
                        className={`flex min-w-0 items-center gap-2.5 rounded-[var(--radius)] border px-2.5 py-2.5 text-left ${
                          item ? "border-[var(--text)]" : "border-[var(--border)]"
                        }`}
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-[var(--surface-alt)] text-[var(--dim)]">
                          {item ? (
                            <img src={item.sourceUrl} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <SlotIcon slot={slot} size={18} />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs text-[var(--dim)]">{label}</span>
                          <span
                            className={`block truncate text-sm ${
                              item ? "font-semibold" : "text-[var(--dim)]"
                            }`}
                          >
                            {item?.name || defaultLabel}
                          </span>
                        </span>
                        {item && <Check size={16} className="shrink-0" aria-hidden />}
                      </button>
                    );
                  })}
                </div>
              </div>
              <p className="mt-2 text-xs text-[var(--dim)]">
                タップして着せ替え。服の選んでない所は黒T・黒デニム・黒シューズ、小物は「なし」になるよ
              </p>

              {hasSavedAvatar ? (
                <>
                  <p className="mt-5 flex items-center gap-1.5 text-sm font-semibold">
                    <Lock size={15} aria-hidden />
                    保存済みアバター使用中
                    <span className="font-normal text-[var(--dim)]">
                      顔・体型は固定で、服だけ着せ替えるよ
                    </span>
                  </p>
                  {savedMissing.length > 0 && (
                    <button
                      type="button"
                      onClick={() => requestSavedFill.mutate()}
                      disabled={busy}
                      className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-[var(--link)] disabled:opacity-50"
                    >
                      <RotateCw size={15} aria-hidden />
                      12方向回転に拡張する（残り{savedMissing.length}方向を追加生成）
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setTab("custom")}
                  className="mt-5 flex items-center gap-1.5 text-sm font-semibold text-[var(--link)]"
                >
                  <Lock size={15} aria-hidden />
                  アバターを保存すると、試着で顔を作り直さなくなるよ
                </button>
              )}

              {latestFailedJob && !pendingJob && (
                <div className="mt-4 flex items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5">
                  <p role="alert" className="flex-1 text-sm font-semibold text-[var(--danger)]">
                    {latestFailedJob.error || "生成に失敗したよ。もう一度試してね"}
                  </p>
                  <button
                    type="button"
                    aria-label="失敗メッセージを閉じる"
                    onClick={() => setDismissedJobId(latestFailedJob.id)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--surface)]"
                  >
                    <X size={14} aria-hidden />
                  </button>
                </div>
              )}
              {error && (
                <p role="alert" className="mt-3 text-sm font-semibold text-[var(--danger)]">{error}</p>
              )}
              {notice && !busy && (
                <p className="mt-3 text-center text-sm font-semibold text-[var(--dim)]">{notice}</p>
              )}

              {history ? null : defaultSelection && !matchedRender ? (
                hasSavedAvatar ? (
                  <p className="mt-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 text-center text-sm font-semibold text-[var(--dim)]">
                    保存済みアバターを表示中。服を選ぶと、この顔・体型のまま着せ替えて生成するよ
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTab("custom")}
                    className="mt-6 flex w-full items-center justify-center gap-2 rounded-[var(--radius)] metal-dark py-4 text-base font-semibold text-[var(--on-accent)]"
                  >
                    <SlidersHorizontal size={19} aria-hidden />
                    アバターカスタムでアバターを作って保存する
                  </button>
                )
              ) : (
                <GlassActionButton
                  material="tinted"
                  size="lg"
                  className="mt-6 w-full justify-center bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900"
                  disabled={(busy && !ownActionPending) || (!hasSavedAvatar && !profile.photos.length)}
                  pendingLabel="生成中…12方向ぶん、数分かかるよ"
                  successLabel="生成できたよ"
                  errorLabel="生成に失敗したよ。もう一度押してね"
                  resetAfter={5000}
                  onAction={async () => {
                    setOwnActionPending(true);
                    try {
                      const data = await requestOutfit.mutateAsync(
                        Boolean(matchedRender) && !outfitPartial,
                      );
                      await waitForJob(data.job.id);
                    } finally {
                      setOwnActionPending(false);
                      invalidate();
                    }
                  }}
                  onActionError={(e) => setError(errText(e))}
                >
                  {busy && !ownActionPending
                    ? progress || "生成中…"
                    : needsOutfitGenerate
                      ? "このコーデで全身生成（12方向）"
                      : outfitPartial
                        ? `残り${stageMissing.length}方向を生成`
                        : "このコーデを再生成"}
                </GlassActionButton>
              )}
              {pendingJob && (
                <button
                  type="button"
                  onClick={() => cancelJob.mutate(pendingJob.id)}
                  disabled={cancelJob.isPending}
                  className="mt-2 w-full py-1.5 text-sm font-semibold text-[var(--dim)] disabled:opacity-50"
                >
                  生成をキャンセル
                </button>
              )}
              <p className="mt-2 text-center text-xs leading-relaxed text-[var(--dim)]">
                {hasSavedAvatar
                  ? savedMissing.length > 0
                    ? `先に保存アバターの残り${savedMissing.length}方向を追加生成してから、その12方向を土台にコーデを生成するよ。顔・髪型・体型は保存アバターのまま。数分かかるから生成中はこのまま待っててね`
                    : "保存済みアバター12方向を土台に、服だけを着せ替えて生成するよ。顔・髪型・体型は保存アバターのまま。12方向ぶんで数分かかるから、生成中はこのまま待っててね"
                  : `登録した写真${profile.photos.length}枚を直接参照して12方向で生成するよ。アバターを保存すると顔・体型が固定されるよ。数分かかるから、生成中はこのまま待っててね`}
              </p>
            </section>

            <div className="mt-8 lg:mt-0">
              <div
                className="relative isolate grid grid-cols-2 gap-1 rounded-full bg-black/[0.05] p-1 dark:bg-white/[0.08]"
                role="tablist"
                aria-label="ワードローブとコーデ履歴の切り替え"
                data-glass-host=""
              >
                <GlassLens value={dressSubTab} />
                {([
                  ["wardrobe", "ワードローブ", items.length],
                  ["history", "コーデ履歴", renders.length],
                ] as const).map(([value, label, count]) => (
                  <button
                    key={value}
                    type="button"
                    role="tab"
                    aria-selected={dressSubTab === value}
                    onClick={() => setDressSubTab(value)}
                    className={`relative flex h-10 items-center justify-center gap-1.5 rounded-full text-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-[#3291FF] ${
                      dressSubTab === value
                        ? "font-semibold text-neutral-900 dark:text-white [[data-glass-traveling]_&]:text-neutral-500 dark:[[data-glass-traveling]_&]:text-neutral-400"
                        : "font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
                    }`}
                  >
                    {dressSubTab === value && (
                      <span
                        aria-hidden
                        data-glass-highlight=""
                        className="absolute inset-0 rounded-full bg-white [[data-glass-moving]_&]:opacity-0 dark:bg-neutral-700"
                      />
                    )}
                    <span className="relative z-20 flex items-center gap-1.5">
                      {label}
                      <span className="rounded-full bg-black/[0.07] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums dark:bg-white/[0.12]">
                        {count}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
              {dressSubTab === "history" ? (
                <section aria-label="コーデ履歴" className="mt-5">
                  <div className="flex items-baseline justify-between">
                    <h2 className="text-xl font-semibold tracking-[-0.01em]">コーデ履歴</h2>
                    <p className="text-sm tabular-nums text-[var(--dim)]">
                      {renders.length} OUTFITS
                    </p>
                  </div>
                  {renders.length === 0 ? (
                    <div className="mt-6 rounded-[var(--radius)] border border-dashed border-[var(--border)] px-5 py-10 text-center">
                      <p className="font-semibold">まだコーデ履歴がないよ</p>
                      <p className="mx-auto mt-1 max-w-xs text-sm leading-relaxed text-[var(--dim)]">
                        服を選んで「このコーデで全身生成」すると、ここに履歴がたまっていくよ。タップすると12方向で見返せるよ。
                      </p>
                    </div>
                  ) : (
                  <ul className="mt-4 grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-4">
                    {renders.map((render, renderIndex) => {
                      const thumb = render.views.front ?? render.views.right ??
                        render.views.back ?? render.views.left;
                      const active = render.id === (history ?? matchedRender)?.id;
                      const itemNames = SLOTS
                        .map(({ key }) => items.find((i) => i.id === render[key])?.name)
                        .filter(Boolean)
                        .join(" / ");
                      return (
                        <li
                          key={render.id}
                          className="rise-in relative"
                          style={{ animationDelay: `${Math.min(renderIndex, 11) * 45}ms` }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setHistoryId(render.id);
                              resetViewer(v => v + 1);
                              window.scrollTo({
                                top: 0,
                                behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
                                  ? "auto"
                                  : "smooth",
                              });
                            }}
                            aria-label={`コーデを読み込む（${new Date(render.createdAt).toLocaleDateString("ja-JP")}生成）`}
                            aria-pressed={active}
                            className={`relative block w-full overflow-hidden rounded-[var(--radius)] border-2 bg-[var(--surface-alt)] ${
                              active ? "border-[var(--text)]" : "border-transparent"
                            }`}
                          >
                            {thumb ? (
                              <img src={thumb} alt="" className="aspect-[2/3] w-full object-cover object-top" loading="lazy" />
                            ) : (
                              <span className="flex aspect-[2/3] w-full items-center justify-center text-xs font-semibold text-[var(--dim)]">
                                未生成
                              </span>
                            )}
                            <span className="absolute bottom-1.5 left-1.5 max-w-[calc(100%-12px)] truncate rounded-[8px] bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
                              {hairstyleLabel(render.hairstyle, render.hairstyleRefName)}
                            </span>
                          </button>
                          <span className="mt-1.5 block truncate text-xs tabular-nums text-[var(--dim)]">
                            {new Date(render.createdAt).toLocaleDateString("ja-JP")}
                            {itemNames ? ` · ${itemNames}` : ""}
                          </span>
                          {confirmDeleteRender === render.id ? (
                            <span className="absolute inset-x-1 top-1 flex gap-1">
                              <button
                                type="button"
                                onClick={() => deleteRender.mutate(render.id)}
                                className="flex-1 rounded-[var(--radius)] bg-[var(--danger)] py-1.5 text-xs font-semibold text-white"
                              >
                                削除する
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteRender(null)}
                                className="flex-1 rounded-[var(--radius)] bg-black/70 py-1.5 text-xs font-semibold text-white"
                              >
                                やめる
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              aria-label="このコーデを削除"
                              onClick={() => setConfirmDeleteRender(render.id)}
                              className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white"
                            >
                              <Trash2 size={14} aria-hidden />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  )}
                </section>
              ) : (
              <section aria-label="ワードローブ" className="mt-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-xl font-semibold tracking-[-0.01em]">ワードローブ</h2>
                  <AddItemButton
                    label="服を追加"
                    onCreated={(item) => {
                      invalidate();
                      setDetailId(item.id);
                    }}
                    onError={setError}
                  />
                </div>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 border-b border-[var(--border)]" role="group" aria-label="カテゴリ絞り込み">
                  {([
                    ["all", "すべて"], ["outer", "アウター"], ["tops", "トップス"],
                    ["bottoms", "ボトムス"], ["shoes", "シューズ"],
                    ["bag", "バッグ"], ["necklace", "ネックレス"],
                    ["cap", "キャップ"], ["eyewear", "アイウェア"], ["other", "その他"],
                  ] as const).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={wardrobeTab === value}
                      onClick={() => setWardrobeTab(value)}
                      className={`-mb-px border-b-2 px-0.5 py-2 text-sm ${
                        wardrobeTab === value
                          ? "border-[var(--text)] font-semibold"
                          : "border-transparent text-[var(--dim)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {items.length === 0 ? (
                  <div className="mt-6 rounded-[var(--radius)] border border-dashed border-[var(--border)] px-5 py-10 text-center">
                    <Shirt size={28} className="mx-auto text-[var(--dim)]" aria-hidden />
                    <p className="mt-3 font-semibold">まだアイテムがないよ</p>
                    <p className="mx-auto mt-1 max-w-xs text-sm leading-relaxed text-[var(--dim)]">
                      メルカリとかで気になった服やバッグ・ネックレス・キャップ・アイウェアのスクショを追加すると、スロットに着せ替えできるようになるよ。寸法が写ってない時は自動で検索して調べるよ。
                    </p>
                  </div>
                ) : visibleItems.length === 0 ? (
                  <p className="mt-8 text-center text-sm text-[var(--dim)]">
                    このカテゴリのアイテムはまだないよ
                  </p>
                ) : (
                  <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3">
                    {visibleItems.map((item, itemIndex) => {
                      const isEquipped = SLOTS.some(
                        ({ slot, key }) => item.category === slot && selection[key] === item.id,
                      );
                      return (
                        <li
                          key={item.id}
                          className="rise-in"
                          style={{ animationDelay: `${Math.min(itemIndex, 11) * 45}ms` }}
                        >
                          <button
                            type="button"
                            onClick={() => setDetailId(item.id)}
                            aria-label={`${item.name || "名前未設定のアイテム"}の詳細を開く`}
                            className="block w-full text-left"
                          >
                            <span className="relative block overflow-hidden rounded-[var(--radius)] bg-[var(--surface-alt)]">
                              <img
                                src={item.sourceUrl}
                                alt={item.name ? `${item.name}の商品画像` : "商品画像"}
                                className="aspect-[2/3] w-full object-cover object-top"
                                loading="lazy"
                              />
                              {isEquipped && (
                                <span className="absolute left-2 top-2 rounded-[8px] metal-dark px-2 py-0.5 text-xs font-semibold text-[var(--on-accent)]">
                                  {isAccessorySlot(item.category as Slot) ? "装着中" : "着用中"}
                                </span>
                              )}
                              {item.dimensionsText ? (
                                <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-[8px] bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">
                                  <Ruler size={12} aria-hidden />寸法あり
                                </span>
                              ) : (
                                <span className="absolute bottom-2 left-2 rounded-[8px] bg-black/45 px-2 py-0.5 text-xs font-semibold text-white">
                                  寸法なし
                                </span>
                              )}
                              {item.favorite && (
                                <Star size={18} className="absolute right-2 top-2 fill-[var(--text)] text-[var(--text)]" aria-hidden />
                              )}
                            </span>
                            <span className="mt-2 block truncate text-sm font-semibold">
                              {item.name || "名前未設定"}
                            </span>
                            <span className="block truncate text-[13px] tabular-nums text-[var(--dim)]">
                              {[item.brand || null, yen(item.priceYen),
                                item.sizeLabel ? `サイズ ${item.sizeLabel}` : null]
                                .filter(Boolean).join(" · ") || CATEGORY_LABEL[item.category]}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
              )}
            </div>
          </div>
        )}
      </main>

      {sheet && (
        <Sheet
          title={`${SLOTS.find((s) => s.slot === sheet)?.label ?? ""}を選ぶ`}
          onClose={() => setSheet(null)}
        >
          <SlotPicker
            slot={sheet}
            items={items.filter((i) => i.category === sheet)}
            equippedId={selection[SLOTS.find((s) => s.slot === sheet)?.key ?? "topsId"]}
            onEquip={(id) => {
              equip(sheet, id);
              setSheet(null);
            }}
            onOpenItem={(id) => {
              setSheet(null);
              setDetailId(id);
            }}
            onCreated={(item) => {
              invalidate();
              equip(sheet, item.id);
              setSheet(null);
              setNotice(
                item.dimensionsText
                  ? `「${item.name}」を追加して着せたよ。寸法も取得済み`
                  : `「${item.name}」を追加して着せたよ。寸法は見つからなかったから詳細で検索ワードを直せるよ`,
              );
            }}
            onError={setError}
          />
        </Sheet>
      )}
      {detailItem && (
        <Sheet title={detailItem.name || "アイテム詳細"} onClose={() => setDetailId(null)}>
          <ItemDetail
            key={detailItem.id}
            item={detailItem}
            selection={selection}
            jobs={jobs}
            onChanged={invalidate}
            onEquip={(slot) => {
              equip(slot, detailItem.id);
              setDetailId(null);
              setNotice(`「${detailItem.name}」を着せたよ。生成ボタンでコーデを作ってね`);
            }}
            onDeleted={() => {
              setDetailId(null);
              invalidate();
            }}
          />
        </Sheet>
      )}
    </div>
  );
}

function SetupHero({ onSetup }: { onSetup: () => void }) {
  return (
    <div className="tab-in mx-auto max-w-lg py-8">
      <div>
        <ScanFace size={36} aria-hidden />
        <h1 className="mt-4 text-2xl font-semibold leading-snug tracking-[-0.01em]">
          自分の写真から
          <br />
          着せ替えアバターを作ろう
        </h1>
        <ol className="mt-6 text-base leading-relaxed">
          <li className="flex items-baseline gap-3 border-t border-[var(--border)] py-3"><StepNum n={1} />自分の写真を複数枚＋身長・体重を登録（枚数が多いほど顔が似るよ）</li>
          <li className="flex items-baseline gap-3 border-t border-[var(--border)] py-3"><StepNum n={2} />全身アバターを12方向で生成して保存（ドラッグで滑らかに回転・ピンチズームできる）</li>
          <li className="flex items-baseline gap-3 border-y border-[var(--border)] py-3"><StepNum n={3} />保存アバターにアウター／トップス／ボトムス／シューズを着せ替えて生成</li>
        </ol>
        <button
          type="button"
          onClick={onSetup}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-[var(--radius)] metal-dark py-3.5 font-semibold text-[var(--on-accent)] active:opacity-80"
        >
          <Camera size={18} aria-hidden />
          写真を登録する
        </button>
        <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
          生成は登録した写真を直接参照する方式だよ。枚数が多いほど顔が似るよ。
        </p>
      </div>
    </div>
  );
}

function StepNum({ n }: { n: number }) {
  return (
    <span className="w-5 shrink-0 text-sm font-semibold tabular-nums text-[var(--dim)]">
      {n}
    </span>
  );
}


// Magic UI Number Ticker: counts smoothly to the new value.
function NumberTicker({ value, suffix = "" }: { value: number; suffix?: string }) {
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(value);
  useEffect(() => {
    const from = fromRef.current;
    if (from === value) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      fromRef.current = value;
      setDisplay(value);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 600);
      const eased = 1 - (1 - t) ** 3;
      const current = Math.round(from + (value - from) * eased);
      setDisplay(current);
      fromRef.current = current;
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <span className="tabular-nums">
      {display}
      {suffix}
    </span>
  );
}

function GenerationProgress({
  done,
  total,
  active,
}: {
  done: number;
  total: number;
  active: boolean;
}) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div className="glass-rise mt-3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="生成の進捗">
      <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-alt)] shadow-[inset_0_1px_2px_rgba(0,0,0,0.18)]">
        <div
          className={active ? "progress-metal h-full rounded-full" : "metal-dark h-full rounded-full"}
          style={{ width: `${Math.max(pct, done > 0 ? 4 : 0)}%` }}
        />
      </div>
      <p className="mt-1.5 flex items-baseline justify-between text-xs font-semibold text-[var(--dim)]">
        <span>
          {done}/{total}方向
        </span>
        <NumberTicker value={pct} suffix="%" />
      </p>
    </div>
  );
}

// ---- Frame normalization ---------------------------------------------------
// Generated views can differ in canvas size and subject scale per angle,
// which makes the background jump while rotating. Every frame is redrawn
// onto one fixed 2:3 studio canvas: background sampled from the corners,
// subject detected against it, then scaled so the body height is exactly
// 88% of the frame, head at 6%, feet at 94%, horizontally centered.
// Falls back to a plain contain-fit on the same canvas when detection or
// canvas readback is unavailable, so the rectangle size never varies.
const normalizedCache = new Map<string, Promise<string>>();

function loadImage(src: string, cors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function normalizeFrame(url: string): Promise<string> {
  const W = 810;
  const H = 1080;
  let img: HTMLImageElement;
  try {
    img = await loadImage(url, true);
  } catch {
    img = await loadImage(url, false);
  }
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx2d = canvas.getContext("2d");
  if (!ctx2d) return url;
  // Sample the studio background from the corners of a small copy.
  const bg = "rgb(237,237,239)";
  let topColor: number[] | null = null;
  let bottomColor: number[] | null = null;
  let bbox: { x0: number; y0: number; x1: number; y1: number } | null = null;
  try {
    const aw = 192;
    const ah = Math.max(1, Math.round((aw * img.naturalHeight) / img.naturalWidth));
    const analysis = document.createElement("canvas");
    analysis.width = aw;
    analysis.height = ah;
    const actx = analysis.getContext("2d", { willReadFrequently: true });
    if (actx) {
      actx.drawImage(img, 0, 0, aw, ah);
      const data = actx.getImageData(0, 0, aw, ah).data;
      const corner = (x: number, y: number) => {
        const i = (y * aw + x) * 4;
        return [data[i] ?? 237, data[i + 1] ?? 237, data[i + 2] ?? 239];
      };
      const corners = [
        corner(2, 2), corner(aw - 3, 2), corner(2, ah - 3), corner(aw - 3, ah - 3),
      ];
      const avg = [0, 1, 2].map(
        (c) => Math.round(corners.reduce((sum, px) => sum + (px[c] ?? 0), 0) / corners.length),
      );
      topColor = [0, 1, 2].map(
        (c) => Math.round(((corners[0]?.[c] ?? 237) + (corners[1]?.[c] ?? 237)) / 2),
      );
      bottomColor = [0, 1, 2].map(
        (c) => Math.round(((corners[2]?.[c] ?? 237) + (corners[3]?.[c] ?? 237)) / 2),
      );
      const bounds = subjectBounds(data, aw, ah, avg);
      if (bounds) {
        const { x0, y0, x1, y1 } = bounds;
        const sx = img.naturalWidth / aw;
        const sy = img.naturalHeight / ah;
        bbox = { x0: x0 * sx, y0: y0 * sy, x1: x1 * sx, y1: y1 * sy };
      }
    }
  } catch {
    bbox = null;
  }
  ctx2d.fillStyle = bg;
  ctx2d.fillRect(0, 0, W, H);
  if (bbox) {
    const subjectH = bbox.y1 - bbox.y0;
    const scale = (0.88 * H) / subjectH;
    const dx = W / 2 - ((bbox.x0 + bbox.x1) / 2) * scale;
    const dy = 0.06 * H - bbox.y0 * scale;
    ctx2d.drawImage(img, dx, dy, img.naturalWidth * scale, img.naturalHeight * scale);
  } else {
    const scale = Math.min(W / img.naturalWidth, H / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx2d.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  }
  // Flatten the studio background to one fixed color: pixels close to the
  // expected vertical background gradient become #EDEDEF, with a soft
  // blend band so subject edges stay clean. This removes per-angle
  // background tone/size differences entirely.
  if (topColor && bottomColor) {
    try {
      const imageData = ctx2d.getImageData(0, 0, W, H);
      const px = imageData.data;
      const exterior = exteriorMask(px, W, H, topColor, bottomColor);
      for (let y = 0; y < H; y++) {
        const t = y / H;
        const er = (topColor[0] ?? 237) + ((bottomColor[0] ?? 237) - (topColor[0] ?? 237)) * t;
        const eg = (topColor[1] ?? 237) + ((bottomColor[1] ?? 237) - (topColor[1] ?? 237)) * t;
        const eb = (topColor[2] ?? 239) + ((bottomColor[2] ?? 239) - (topColor[2] ?? 239)) * t;
        for (let x = 0; x < W; x++) {
          if (!exterior(x, y)) continue;
          const i = (y * W + x) * 4;
          const dr = (px[i] ?? 0) - er;
          const dg = (px[i + 1] ?? 0) - eg;
          const db = (px[i + 2] ?? 0) - eb;
          const dist = Math.sqrt(dr * dr + dg * dg + db * db);
          if (dist < 38) {
            const blend = dist <= 18 ? 1 : 1 - (dist - 18) / 20;
            px[i] = Math.round((px[i] ?? 0) + (237 - (px[i] ?? 0)) * blend);
            px[i + 1] = Math.round((px[i + 1] ?? 0) + (237 - (px[i + 1] ?? 0)) * blend);
            px[i + 2] = Math.round((px[i + 2] ?? 0) + (239 - (px[i + 2] ?? 0)) * blend);
          }
        }
      }
      ctx2d.putImageData(imageData, 0, 0);
    } catch {
      // Keep the unflattened normalized frame.
    }
  }
  try {
    return canvas.toDataURL("image/jpeg", 0.92);
  } catch {
    return url;
  }
}

function useNormalizedViews(views: Views): Views {
  const [normalized, setNormalized] = useState<Partial<Record<Angle, { url: string; result: string }>>>({});
  const urlsKey = ANGLES.map(({ angle }) => views[angle] ?? "").join("|");
  useEffect(() => {
    let cancelled = false;
    for (const { angle } of ANGLES) {
      const url = views[angle];
      if (!url) continue;
      let promise = normalizedCache.get(url);
      if (!promise) {
        promise = normalizeFrame(url).catch(() => url);
      }
      normalizedCache.delete(url);
      normalizedCache.set(url, promise);
      while (normalizedCache.size > 36) {
        const oldest = normalizedCache.keys().next().value;
        if (oldest === undefined) break;
        normalizedCache.delete(oldest);
      }
      void promise.then((result) => {
        if (!cancelled) {
          setNormalized((prev) =>
            prev[angle]?.url === url && prev[angle]?.result === result ? prev : { ...prev, [angle]: { url, result } },
          );
        }
      });
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlsKey]);
  const out = { ...views };
  for (const { angle } of ANGLES) {
    const frame = normalized[angle];
    if (frame && frame.url === views[angle]) out[angle] = frame.result;
  }
  return out;
}

// Turntable stage: one-finger drag rotates through the 12 generated views
// (30-degree steps, crossfading between neighboring frames; older
// 4-direction renders crossfade across their wider gaps), pinch (or wheel)
// zooms, drag pans while zoomed, double-tap resets. MotionSites staging:
// ghost word behind the subject (multiply blend, parallax with rotation),
// cinematic blur entrance on appearance / outfit switch / generation
// completion, liquid-glass floating chips, film grain over the stage.
function Turntable({
  views: rawViews,
  resetVersion,
  ghostWord,
  badge,
  heightLabel,
  emptyText,
  generating,
  progress,
}: {
  views: Views;
  resetVersion: number;
  ghostWord?: string;
  badge: string | null;
  heightLabel: string | null;
  emptyText?: string;
  generating?: boolean;
  progress?: { done: number; total: number } | null;
}) {
  const [angle, onAngle] = useState(0);
  const views = useNormalizedViews(rawViews);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const stageRef = useRef<HTMLDivElement>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const gestureRef = useRef<{
    mode: "rotate" | "pan" | "pinch";
    startX: number;
    startY: number;
    startAngle: number;
    startZoom: number;
    startPan: { x: number; y: number };
    startDist: number;
    startMid: { x: number; y: number };
    moved: boolean;
    lastX: number;
    lastT: number;
    velocity: number;
  } | null>(null);
  const angleRef = useRef(angle);
  angleRef.current = angle;
  const momentumRef = useRef(0);
  const lastTapRef = useRef(0);
  // Cinematic entrance bookkeeping: enterKey replays the blur entrance,
  // exitSrc is the previous outfit dissolving out underneath it.
  const [enterKey, setEnterKey] = useState(0);
  const [exitSrc, setExitSrc] = useState<string | null>(null);
  const angleAnimRef = useRef(0);
  useEffect(() => {
    cancelAnimationFrame(angleAnimRef.current);
    cancelAnimationFrame(momentumRef.current);
    onAngle(0);
    setZoom(1);
    setPan({x: 0, y: 0});
  }, [resetVersion]);
  const identityRef = useRef<string | null>(null);
  const lastSrcRef = useRef<string | null>(null);
  const wasGeneratingRef = useRef(false);
  const exitTimerRef = useRef(0);
  const reducedMotion = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const normalized = ((angle % 360) + 360) % 360;
  const available = ANGLES.filter(({ angle: a }) => views[a]);
  // Bracketing available frames around the current angle, crossfaded by
  // position between them (30-degree steps when complete, wider for older
  // 4-direction renders).
  let frameA: { angle: Angle; deg: number } | null = null;
  let frameB: { angle: Angle; deg: number } | null = null;
  let frac = 0;
  if (available.length === 1) {
    frameA = available[0] ?? null;
  } else if (available.length > 1) {
    const prev = [...available].reverse().find(({ deg }) => deg <= normalized);
    const nextFrame = available.find(({ deg }) => deg > normalized);
    if (prev && nextFrame) {
      frameA = prev;
      frameB = nextFrame;
      frac = (normalized - prev.deg) / (nextFrame.deg - prev.deg);
    } else if (prev) {
      const first = available[0];
      if (first) {
        frameA = prev;
        frameB = { angle: first.angle, deg: first.deg + 360 };
        frac = (normalized - prev.deg) / (first.deg + 360 - prev.deg);
      }
    } else {
      const last = available[available.length - 1];
      const first = available[0];
      if (last && first) {
        frameA = { angle: last.angle, deg: last.deg - 360 };
        frameB = first;
        frac = (normalized - (last.deg - 360)) / (first.deg - (last.deg - 360));
      }
    }
  }
  const nearest =
    ANGLES.reduce((best, entry) => {
      const diff = Math.abs(((normalized - entry.deg + 540) % 360) - 180);
      const bestDiff = Math.abs(((normalized - best.deg + 540) % 360) - 180);
      return diff < bestDiff ? entry : best;
    }, ANGLES[0] ?? { angle: "front" as Angle, label: "正面", deg: 0 });
  // Cardinal direction the glass lens rests on (nearest generated one).
  const activeCardinal =
    CARDINAL_ANGLES.find(({ angle: a, deg }) => {
      const diff = ((normalized - deg + 540) % 360) - 180;
      return Math.abs(diff) <= 45 && Boolean(views[a]);
    })?.angle ?? null;
  const squeeze = 1 - 0.05 * Math.sin(frac * Math.PI);
  const primarySrc = frameA ? (views[frameA.angle] ?? null) : null;
  // Identity of what's on stage (raw front frame; normalization swaps in a
  // data URL for the same frame and must not replay the entrance).
  const identity =
    rawViews.front ?? ANGLES.map(({ angle: a }) => rawViews[a]).find(Boolean) ?? null;

  // Appearance / outfit switch: new layer enters cinematically while the
  // previous outfit dissolves out underneath.
  useEffect(() => {
    if (!identity || identity === identityRef.current) return;
    const prevIdentity = identityRef.current;
    identityRef.current = identity;
    if (prevIdentity && lastSrcRef.current && !reducedMotion()) {
      setExitSrc(lastSrcRef.current);
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = window.setTimeout(() => setExitSrc(null), 700);
    }
    setEnterKey((k) => k + 1);
  }, [identity]);

  // Track the displayed frame for the exit snapshot. Declared after the
  // identity effect so it still holds the previous outfit's frame when an
  // outfit switch lands.
  useEffect(() => {
    if (primarySrc) lastSrcRef.current = primarySrc;
  }, [primarySrc]);

  // Generation finishing replays the cinematic entrance on the result.
  useEffect(() => {
    if (wasGeneratingRef.current && !generating && available.length > 0) {
      setEnterKey((k) => k + 1);
    }
    wasGeneratingRef.current = Boolean(generating);
  }, [generating, available.length]);

  // Animated rotation for buttons / cardinal jumps / snap: ease-out-quint
  // along the shortest arc, so the frame crossfade reads as one shared
  // 650ms transition instead of a jump.
  const animateAngleTo = (target: number, duration = 650) => {
    cancelAnimationFrame(angleAnimRef.current);
    cancelAnimationFrame(momentumRef.current);
    const start = angleRef.current;
    const delta = ((target - start + 540) % 360) - 180;
    if (reducedMotion() || duration <= 0 || delta === 0) {
      onAngle(start + delta);
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - (1 - p) ** 4;
      onAngle(start + delta * eased);
      if (p < 1) angleAnimRef.current = requestAnimationFrame(step);
    };
    angleAnimRef.current = requestAnimationFrame(step);
  };

  // Settle onto the nearest generated frame after a drag or flick.
  const snapToFrame = () => {
    if (available.length === 0) return;
    const current = ((angleRef.current % 360) + 360) % 360;
    const nearestFrame = available.reduce((best, entry) => {
      const diff = Math.abs(((current - entry.deg + 540) % 360) - 180);
      const bestDiff = Math.abs(((current - best.deg + 540) % 360) - 180);
      return diff < bestDiff ? entry : best;
    }, available[0] ?? { angle: "front" as Angle, label: "正面", deg: 0 });
    animateAngleTo(nearestFrame.deg, 420);
  };

  // Ghost word sizing: fit the stage width (container query units), heavy
  // latin caps run ~0.64em per character, Japanese glyphs a full 1em.
  const ghost = (ghostWord ?? "TRY ON").trim().slice(0, 14) || "TRY ON";
  const ghostIsLatin = /^[\x00-\x7F]+$/.test(ghost);
  const ghostFontCqw = Math.min(
    30,
    (ghostIsLatin ? 150 : 96) / Math.max(ghost.length, 4),
  );
  const ghostShift = Math.sin((normalized * Math.PI) / 180) * -16;

  const clampPan = (x: number, y: number, scale: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x, y };
    const maxX = ((scale - 1) * rect.width) / 2;
    const maxY = ((scale - 1) * rect.height) / 2;
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  const resetZoom = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const applyZoom = (nextZoom: number, center?: { x: number; y: number }) => {
    const clamped = Math.max(1, Math.min(4, nextZoom));
    if (clamped === 1) {
      resetZoom();
      return;
    }
    setPan((prev) => {
      if (!center) return clampPan(prev.x, prev.y, clamped);
      // Keep the point under the pinch/wheel center stable while scaling.
      const ratio = clamped / zoom;
      return clampPan(
        center.x - (center.x - prev.x) * ratio,
        center.y - (center.y - prev.y) * ratio,
        clamped,
      );
    });
    setZoom(clamped);
  };

  const stageCenter = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: clientX - rect.left - rect.width / 2,
      y: clientY - rect.top - rect.height / 2,
    };
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.target instanceof Element && e.target.closest("button")) return;
    cancelAnimationFrame(momentumRef.current);
    cancelAnimationFrame(angleAnimRef.current);
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const points = [...pointersRef.current.values()];
    if (points.length === 2) {
      const [a, b] = points as [{ x: number; y: number }, { x: number; y: number }];
      gestureRef.current = {
        mode: "pinch",
        startX: e.clientX,
        startY: e.clientY,
        startAngle: angle,
        startZoom: zoom,
        startPan: pan,
        startDist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        startMid: stageCenter((a.x + b.x) / 2, (a.y + b.y) / 2),
        moved: true,
        lastX: e.clientX,
        lastT: performance.now(),
        velocity: 0,
      };
    } else if (points.length === 1) {
      gestureRef.current = {
        mode: zoom > 1 ? "pan" : "rotate",
        startX: e.clientX,
        startY: e.clientY,
        startAngle: angle,
        startZoom: zoom,
        startPan: pan,
        startDist: 0,
        startMid: { x: 0, y: 0 },
        moved: false,
        lastX: e.clientX,
        lastT: performance.now(),
        velocity: 0,
      };
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const gesture = gestureRef.current;
    if (!gesture) return;
    const points = [...pointersRef.current.values()];
    if (gesture.mode === "pinch" && points.length === 2) {
      const [a, b] = points as [{ x: number; y: number }, { x: number; y: number }];
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const nextZoom = Math.max(1, Math.min(4, (gesture.startZoom * dist) / gesture.startDist));
      const mid = stageCenter((a.x + b.x) / 2, (a.y + b.y) / 2);
      if (nextZoom === 1) {
        resetZoom();
        return;
      }
      const ratio = nextZoom / gesture.startZoom;
      setZoom(nextZoom);
      setPan(
        clampPan(
          mid.x - (gesture.startMid.x - gesture.startPan.x) * ratio,
          mid.y - (gesture.startMid.y - gesture.startPan.y) * ratio,
          nextZoom,
        ),
      );
      return;
    }
    if (points.length !== 1) return;
    const dx = e.clientX - gesture.startX;
    const dy = e.clientY - gesture.startY;
    if (Math.abs(dx) + Math.abs(dy) > 6) gesture.moved = true;
    if (gesture.mode === "rotate") {
      const now = performance.now();
      const dt = Math.max(1, now - gesture.lastT);
      // Smoothed, capped release velocity so flicks feel weighted rather
      // than jittery (instant samples spike on the last pointer event).
      const instant = ((e.clientX - gesture.lastX) * 0.6) / dt;
      gesture.velocity = Math.max(
        -1,
        Math.min(1, gesture.velocity * 0.65 + instant * 0.35),
      );
      gesture.lastX = e.clientX;
      gesture.lastT = now;
      onAngle(gesture.startAngle + dx * 0.6);
    } else if (gesture.mode === "pan") {
      setPan(clampPan(gesture.startPan.x + dx, gesture.startPan.y + dy, zoom));
    }
  };

  const endPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.type === "pointercancel") {
      pointersRef.current.clear();
      gestureRef.current = null;
      lastTapRef.current = 0;
      cancelAnimationFrame(momentumRef.current);
      return;
    }
    const wasTap = gestureRef.current && !gestureRef.current.moved && pointersRef.current.size === 1;
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) {
      const gesture = gestureRef.current;
      const wasRotateDrag = gesture?.mode === "rotate" && gesture.moved;
      // A finger held still before release should not flick: velocity
      // samples older than 90ms are stale.
      const releaseVelocity =
        wasRotateDrag && gesture && performance.now() - gesture.lastT <= 90
          ? gesture.velocity
          : 0;
      gestureRef.current = null;
      if (Math.abs(releaseVelocity) > 0.08 && !reducedMotion()) {
        // Time-based inertia decay (frame-rate independent), then settle
        // onto the nearest generated frame.
        let velocity = releaseVelocity;
        let lastT = performance.now();
        const spin = (now: number) => {
          // Decay by real elapsed time so inertia always ends promptly,
          // even when frames are sparse; cap the per-frame travel.
          const dt = Math.max(1, now - lastT);
          lastT = now;
          velocity *= 0.94 ** (dt / 16.7);
          if (Math.abs(velocity) < 0.02) {
            snapToFrame();
            return;
          }
          onAngle(angleRef.current + velocity * Math.min(dt, 50));
          momentumRef.current = requestAnimationFrame(spin);
        };
        momentumRef.current = requestAnimationFrame(spin);
      } else if (wasRotateDrag) {
        snapToFrame();
      }
      if (wasTap) {
        const now = Date.now();
        if (now - lastTapRef.current < 320) {
          if (zoom > 1) resetZoom();
          else applyZoom(2.2, stageCenter(e.clientX, e.clientY));
          lastTapRef.current = 0;
        } else {
          lastTapRef.current = now;
        }
      }
    } else if (pointersRef.current.size === 1) {
      // Pinch ended with one finger left: continue as pan/rotate from here.
      const [point] = [...pointersRef.current.values()] as [{ x: number; y: number }];
      gestureRef.current = {
        mode: zoom > 1 ? "pan" : "rotate",
        startX: point.x,
        startY: point.y,
        startAngle: angle,
        startZoom: zoom,
        startPan: pan,
        startDist: 0,
        startMid: { x: 0, y: 0 },
        moved: true,
        lastX: point.x,
        lastT: performance.now(),
        velocity: 0,
      };
    }
  };

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const applyZoomRef = useRef(applyZoom);
  applyZoomRef.current = applyZoom;
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      if (!e.ctrlKey && zoomRef.current === 1) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      applyZoomRef.current(zoomRef.current * Math.exp(-e.deltaY * 0.0016), {
        x: e.clientX - rect.left - rect.width / 2,
        y: e.clientY - rect.top - rect.height / 2,
      });
    };
    el.addEventListener("wheel", handler, { passive: false });
    return () => el.removeEventListener("wheel", handler);
  }, []);

  useEffect(
    () => () => {
      cancelAnimationFrame(angleAnimRef.current);
      cancelAnimationFrame(momentumRef.current);
      window.clearTimeout(exitTimerRef.current);
    },
    [],
  );

  return (
    <div>
      <div
        className={`metal-bezel -mx-4 p-[3px] sm:mx-0 sm:rounded-[20px] ${generating ? "border-beam" : ""}`}
      >
      <div
        ref={stageRef}
        role="img"
        aria-label={`アバター全身（${nearest.label}付近 ${Math.round(normalized)}度、ドラッグで回転、ピンチでズーム）`}
        className="relative aspect-[3/4] w-full cursor-grab select-none overflow-hidden bg-[var(--stage)] [container-type:inline-size] active:cursor-grabbing sm:rounded-[17px]"
        style={{ touchAction: zoom > 1 ? "none" : "pan-y" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
      >
        {available.length === 0 ? (
          <div className="relative z-[4] flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-[#1d1d1f]">
            <ScanFace size={36} className="text-[#86868b]" aria-hidden />
            <p className="font-semibold">アバター画像がまだないよ</p>
            <p className="text-sm text-[#6e6e73]">{emptyText ?? "下のボタンで全身アバターを生成してね"}</p>
          </div>
        ) : (
          <div
            className="absolute inset-0"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: "center",
            }}
          >
            <div key={enterKey} className="stage-enter absolute inset-0">
              {frameA && frameB && views[frameA.angle] && views[frameB.angle] ? (
                <>
                  <img
                    src={views[frameA.angle] ?? undefined}
                    alt=""
                    draggable={false}
                    className="absolute inset-0 h-full w-full object-cover"
                    style={{ opacity: 1, transform: `scaleX(${squeeze})` }}
                  />
                  <img
                    src={views[frameB.angle] ?? undefined}
                    alt=""
                    draggable={false}
                    className="absolute inset-0 h-full w-full object-cover"
                    style={{ opacity: frac, transform: `scaleX(${squeeze})` }}
                  />
                </>
              ) : (
                <img
                  src={views[available[0]?.angle ?? "front"] ?? undefined}
                  alt=""
                  draggable={false}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )}
            </div>
            {exitSrc && (
              <img
                src={exitSrc}
                alt=""
                draggable={false}
                aria-hidden
                className="stage-exit absolute inset-0 h-full w-full object-cover"
              />
            )}
          </div>
        )}
        <div
          aria-hidden
          className="ghost-word"
          style={{
            fontSize: `${ghostFontCqw}cqw`,
            transform: `translate(calc(-50% + ${ghostShift}px), -50%)`,
            opacity: Math.max(0, 1 - (zoom - 1) * 1.6),
          }}
        >
          <span key={ghost} className="ghost-in block">
            {ghost}
          </span>
        </div>
        <div aria-hidden className="stage-grain" />
        {available.length > 0 && (
          <p
            aria-hidden
            className="liquid-glass pointer-events-none absolute right-3 top-3 z-10 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums text-white"
          >
            {Math.round(normalized)}°・{nearest.label}
          </p>
        )}
        {badge && (
          <GlassCard className="pointer-events-none absolute left-3 top-3 z-10 w-max max-w-[calc(100%-8rem)] rounded-[12px] px-3 py-1.5 text-left text-xs font-semibold">
            {badge}
          </GlassCard>
        )}
        {heightLabel && (
          <GlassCard className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-full px-3 py-1 text-sm font-semibold tabular-nums">
            {heightLabel}
          </GlassCard>
        )}
        {zoom > 1 ? (
          <button
            type="button"
            onClick={resetZoom}
            aria-label="ズームをリセット"
            className="liquid-glass absolute bottom-3 right-3 z-10 flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums text-white"
          >
            <ZoomIn size={13} aria-hidden />
            {Math.round(zoom * 100)}%・タップで戻す
          </button>
        ) : (
          <p className="liquid-glass pointer-events-none absolute bottom-3 right-3 z-10 flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-white">
            <MoveHorizontal size={13} aria-hidden />
            ドラッグ回転・ピンチでズーム
          </p>
        )}
        {progress && progress.total > 1 && (
          <GlassCard className="glass-rise pointer-events-none absolute inset-x-3 bottom-12 z-10 rounded-[16px] px-3.5 py-2.5">
            <div className="flex items-baseline justify-between text-xs font-semibold">
              <span>生成中 {progress.done}/{progress.total}方向</span>
              <NumberTicker
                value={Math.round((progress.done / progress.total) * 100)}
                suffix="%"
              />
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/15 dark:bg-white/25">
              <div
                className="progress-metal h-full rounded-full"
                style={{ width: `${Math.max((progress.done / progress.total) * 100, 3)}%` }}
              />
            </div>
          </GlassCard>
        )}
      </div>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          aria-label="左に30度回転"
          onClick={() =>
            animateAngleTo(Math.round((angleRef.current - 30) / 30) * 30)
          }
          className="metal flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#3a3a3c] dark:text-[#f5f5f7]"
        >
          <RotateCcw size={17} aria-hidden />
        </button>
        <div
          className="relative isolate grid flex-1 grid-cols-4 gap-1 rounded-full bg-black/[0.05] p-1 dark:bg-white/[0.08]"
          role="radiogroup"
          aria-label="向き"
          data-glass-host=""
        >
          <GlassLens value={activeCardinal} />
          {CARDINAL_ANGLES.map(({ angle: a, label, deg }) => {
            const active = activeCardinal === a;
            return (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={!views[a]}
                onClick={() => animateAngleTo(deg)}
                className={`relative flex h-10 items-center justify-center rounded-full text-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-[#3291FF] disabled:opacity-35 ${
                  active
                    ? "font-semibold text-neutral-900 dark:text-white [[data-glass-traveling]_&]:text-neutral-500 dark:[[data-glass-traveling]_&]:text-neutral-400"
                    : "font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
                }`}
              >
                {active && (
                  <span
                    aria-hidden
                    data-glass-highlight=""
                    className="absolute inset-0 rounded-full bg-white [[data-glass-moving]_&]:opacity-0 dark:bg-neutral-700"
                  />
                )}
                <span className="relative z-20">{label}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          aria-label="右に30度回転"
          onClick={() =>
            animateAngleTo(Math.round((angleRef.current + 30) / 30) * 30)
          }
          className="metal flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#3a3a3c] dark:text-[#f5f5f7]"
        >
          <RotateCw size={17} aria-hidden />
        </button>
      </div>
      <input
        type="range"
        min={0}
        max={359}
        value={Math.round(normalized)}
        aria-label="回転角度"
        onPointerDown={() => {
          cancelAnimationFrame(angleAnimRef.current);
          cancelAnimationFrame(momentumRef.current);
        }}
        onChange={(e) => onAngle(Number(e.target.value))}
        className="mt-1 w-full accent-[var(--text)]"
      />
    </div>
  );
}

// The glass controls take an explicit theme; the app itself follows
// prefers-color-scheme, so mirror that here.
function useDarkMode(): boolean {
  const [dark, setDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setDark(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return dark;
}

// Skeleton type (ウェーブ/ストレート/ナチュラル) + frame adjustments.
// Settings feed the avatar generation prompt; they take effect when the
// avatar is regenerated and saved.
function SkeletonControls({
  profile,
  disabled,
  onPatch,
}: {
  profile: Profile;
  disabled: boolean;
  onPatch: (patch: Parameters<typeof api.updateProfile>[0]) => void;
}) {
  const dark = useDarkMode();
  // RangeSlider reports changes continuously and has no commit callback;
  // a pointerup handler can still see the pre-drag value, so persistence
  // is debounced from the change itself (latest value wins).
  const commitTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const debounced =
    (label: string, set: (v: number) => void, commit: (v: number) => void) =>
    (v: number) => {
      set(v);
      const prev = commitTimers.current.get(label);
      if (prev) clearTimeout(prev);
      commitTimers.current.set(label, setTimeout(() => commit(v), 700));
    };
  const [shoulder, setShoulder] = useState(profile.shoulderWidth);
  const [neck, setNeck] = useState(profile.neckLength);
  const [legs, setLegs] = useState(profile.legLength);
  const sliders: {
    label: string;
    low: string;
    high: string;
    value: number;
    set: (v: number) => void;
    commit: (v: number) => void;
  }[] = [
    {
      label: "肩幅", low: "狭い", high: "広い", value: shoulder, set: setShoulder,
      commit: (v) => { if (v !== profile.shoulderWidth) onPatch({ shoulderWidth: v }); },
    },
    {
      label: "首の長さ", low: "短い", high: "長い", value: neck, set: setNeck,
      commit: (v) => { if (v !== profile.neckLength) onPatch({ neckLength: v }); },
    },
    {
      label: "脚の長さ", low: "短い", high: "長い", value: legs, set: setLegs,
      commit: (v) => { if (v !== profile.legLength) onPatch({ legLength: v }); },
    },
  ];
  return (
    <div>
      <p className="text-base font-semibold">
        骨格
        <span className="ml-2 text-xs font-normal text-[var(--dim)]">
          体型の寄せ方。顔ロック変換で反映されるよ
        </span>
      </p>
      <div
        className="relative isolate mt-3 grid grid-cols-3 gap-1 rounded-full bg-black/[0.05] p-1 dark:bg-white/[0.08]"
        role="radiogroup"
        aria-label="骨格タイプを選ぶ"
        data-glass-host=""
      >
        <GlassLens value={profile.skeletonType} disabled={disabled} />
        {SKELETONS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={profile.skeletonType === id}
            disabled={disabled}
            onClick={() => onPatch({ skeletonType: id })}
            className={`relative flex h-10 items-center justify-center rounded-full text-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-[#3291FF] disabled:opacity-50 ${
              profile.skeletonType === id
                ? "font-semibold text-neutral-900 dark:text-white [[data-glass-traveling]_&]:text-neutral-500 dark:[[data-glass-traveling]_&]:text-neutral-400"
                : "font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
            }`}
          >
            {profile.skeletonType === id && (
              <span
                aria-hidden
                data-glass-highlight=""
                className="absolute inset-0 rounded-full bg-white [[data-glass-moving]_&]:opacity-0 dark:bg-neutral-700"
              />
            )}
            <span className="relative z-20">{label}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 px-1 text-sm text-[var(--dim)]">
        {SKELETONS.find((sk) => sk.id === profile.skeletonType)?.desc}
      </p>
      <div className="mt-4 space-y-5">
        {sliders.map(({ label, low, high, value, set, commit }) => (
          <div
            key={label}
            inert={disabled || undefined}
            className={disabled ? "opacity-50" : undefined}
          >
            <RangeSlider
              label={label}
              value={value}
              onChange={debounced(label, set, commit)}
              min={-3}
              max={3}
              step={1}
              size="md"
              theme={dark ? "dark" : "light"}
              color={dark ? "#f5f5f7" : "#1d1d1f"}
            />
            <div className="mt-1 flex items-baseline justify-between px-1 text-xs text-[var(--dim)]">
              <span>{low}</span>
              <span className="tabular-nums">
                {value === 0 ? "標準" : value > 0 ? `+${value}` : `${value}`}
              </span>
              <span>{high}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="閉じる" onClick={onClose} className="absolute inset-0 bg-black/50" />
      <div className="sheet-up relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[16px] bg-[var(--surface)] px-5 pb-safe pt-2 sm:rounded-[16px]">
        <div aria-hidden className="mx-auto mb-2 h-1 w-9 rounded-full bg-[var(--border)] sm:hidden" />
        <div className="sticky top-0 -mx-5 flex items-center justify-between bg-[var(--surface)] px-5 pb-3 pt-1">
          <h2 className="truncate text-lg font-semibold tracking-[-0.01em]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-alt)]"
          >
            <X size={18} aria-hidden />
          </button>
        </div>
        <div className="pb-6">{children}</div>
      </div>
    </div>
  );
}

function FieldLabel({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold">
      {children}
    </label>
  );
}

const inputClass =
  "w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-base outline-none focus:border-[var(--link)]";

// Screenshot upload -> garment analysis -> (auto dimension search when the
// screenshot carries no measurements).
function AddItemButton({
  label,
  categoryHint,
  onCreated,
  onError,
  big,
}: {
  label: string;
  categoryHint?: Slot;
  onCreated: (item: Item) => void;
  onError: (message: string) => void;
  big?: boolean;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [localError, setLocalError] = useState("");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const create = useMutation({
    mutationFn: async (file: File) =>
      api.createItem({ image: await prepareImage(file), categoryHint }),
    onSuccess: (data) => {
      setPreview(null);
      setLocalError("");
      onCreated(data.item);
    },
    onError: (e) => {
      setPreview(null);
      // Show the failure right here: the page-level banner sits at the
      // top of the tab, far from the wardrobe button, so a failed add
      // used to look like nothing happened at all.
      setLocalError(errText(e));
      onError(errText(e));
    },
  });

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setLocalError("");
    setPreview(URL.createObjectURL(file));
    create.mutate(file);
  };

  // A <label> wrapping a visually-hidden (not display:none) file input:
  // programmatic .click() on a display:none input silently fails to open
  // the picker in iOS WKWebView, which is how this app is viewed.
  return (
    <span className={big ? "block w-full" : "inline-block shrink-0"}>
      <label
        aria-label="アイテムのスクリーンショットを選ぶ"
        aria-disabled={create.isPending || undefined}
        className={
          big
            ? `relative block w-full cursor-pointer overflow-hidden rounded-[var(--radius)] border border-dashed border-[var(--border)] ${create.isPending ? "pointer-events-none opacity-80" : ""}`
            : `flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--radius)] metal-dark px-4 py-2 text-sm font-semibold text-[var(--on-accent)] ${create.isPending ? "pointer-events-none opacity-50" : ""}`
        }
      >
        <input
          type="file"
          accept="image/*"
          aria-label="アイテムのスクリーンショットを選ぶ"
          disabled={create.isPending}
          className="sr-only"
          onChange={onPick}
        />
        {big ? (
          preview ? (
            <>
              <img src={preview} alt="選んだアイテムのスクリーンショット" className="max-h-64 w-full object-contain" />
              <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55 px-4 text-center font-semibold text-white">
                <Loader2 size={26} className="animate-spin" aria-hidden />
                アイテムを解析中…寸法がなければ検索もするよ
              </span>
            </>
          ) : (
            <span className="flex flex-col items-center gap-2 px-6 py-10">
              <ImagePlus size={32} aria-hidden />
              <span className="font-semibold">{label}</span>
              <span className="text-sm leading-relaxed text-[var(--dim)]">
                メルカリやネットショップの商品画面でOK。ブランド・サイズ・価格を読み取って、寸法が写ってなければ検索して調べるよ
              </span>
            </span>
          )
        ) : create.isPending ? (
          <><Loader2 size={16} className="animate-spin" aria-hidden />解析中…</>
        ) : (
          <><Plus size={16} aria-hidden />{label}</>
        )}
      </label>
      {localError && (
        <span role="alert" className="mt-2 block max-w-56 text-sm font-semibold text-[var(--danger)]">
          {localError}
        </span>
      )}
    </span>
  );
}

// Hairstyle from a reference photo: upload a celebrity/model photo, name it
// (e.g. "○○風"), tap to apply. Only the hairstyle is extracted/applied —
// the face stays the saved avatar's (face-lock variation flow).
function HairstyleRefPicker({
  profile,
  refs,
  disabled,
  onChanged,
}: {
  profile: Profile;
  refs: HairstyleRef[];
  disabled: boolean;
  onChanged: () => void;
}) {
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [localError, setLocalError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const selected =
    profile.hairstyle === "photo"
      ? (refs.find((r) => r.id === profile.hairstyleRefId) ?? null)
      : null;
  const missingSelected =
    profile.hairstyle === "photo" && profile.hairstyleRefId !== null && !selected;

  const create = useMutation({
    mutationFn: async (file: File) =>
      api.createHairstyleRef({
        image: await prepareImage(file),
        name: name.trim() || undefined,
      }),
    onSuccess: () => {
      setPreview(null);
      setName("");
      setLocalError("");
      onChanged();
    },
    onError: (e) => {
      setPreview(null);
      setLocalError(errText(e));
    },
  });
  const select = useMutation({
    mutationFn: (id: number) =>
      api.updateProfile({ hairstyle: "photo", hairstyleRefId: id }),
    onSuccess: () => {
      setLocalError("");
      onChanged();
    },
    onError: (e) => setLocalError(errText(e)),
  });
  const rename = useMutation({
    mutationFn: (args: { id: number; name: string }) => api.updateHairstyleRef(args),
    onSuccess: () => {
      setLocalError("");
      onChanged();
    },
    onError: (e) => setLocalError(errText(e)),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteHairstyleRef({ id }),
    onSuccess: () => {
      setConfirmDelete(null);
      setLocalError("");
      onChanged();
    },
    onError: (e) => setLocalError(errText(e)),
  });
  const busy = disabled || create.isPending || select.isPending || remove.isPending;

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setLocalError("");
    setPreview(URL.createObjectURL(file));
    create.mutate(file);
  };

  return (
    <div id="hairstyle-photo" className="mt-5 border-t border-[var(--border)] pt-4">
      <p className="flex items-baseline gap-2 text-sm font-semibold">
        写真から髪型
        <span className="text-xs font-normal text-[var(--dim)]">
          芸能人・モデルの写真を貼ると、髪型だけ真似するよ（顔は自分のまま）
        </span>
      </p>
      {missingSelected && (
        <p role="alert" className="mt-2 text-sm font-semibold text-[var(--danger)]">
          選択中の参考写真が削除されてるよ。別の写真を選んでね
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <input
          aria-label="髪型参考写真の名前（例：○○風）"
          {...FIELDS.createHairstyleRef.name}
          placeholder="名前（例：○○風）空なら自動"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={busy}
          className="min-w-0 flex-1 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-base outline-none focus:border-[var(--link)]"
        />
      </div>
      <ul className="mt-3 grid grid-cols-4 gap-2">
        {refs.map((ref) => {
          const isSelected = selected?.id === ref.id;
          const isSaved =
            profile.savedHairstyle === "photo" &&
            profile.savedHairstyleRefId === ref.id;
          return (
            <li key={ref.id} className="relative">
              <button
                type="button"
                disabled={busy}
                onClick={() => select.mutate(ref.id)}
                aria-pressed={isSelected}
                aria-label={`${ref.name}の髪型を適用する`}
                className={`block w-full overflow-hidden rounded-[var(--radius)] border-2 text-left disabled:opacity-50 ${
                  isSelected ? "border-[var(--text)]" : "border-transparent"
                }`}
              >
                <span className="relative block bg-[var(--surface-alt)]">
                  <img
                    src={ref.url}
                    alt={`${ref.name}の参考写真`}
                    className="aspect-square w-full object-cover object-top"
                    loading="lazy"
                  />
                  {(isSelected || isSaved) && (
                    <span className="absolute bottom-1 left-1 rounded-[6px] metal-dark px-1.5 py-0.5 text-[10px] font-semibold text-[var(--on-accent)]">
                      {isSelected && isSaved
                        ? "適用中"
                        : isSelected
                          ? "選択中"
                          : "保存アバター"}
                    </span>
                  )}
                </span>
                <span className="block truncate bg-[var(--surface)] px-1.5 py-1 text-xs font-semibold">
                  {ref.name}
                </span>
              </button>
              {confirmDelete === ref.id ? (
                <span className="absolute inset-x-1 top-1 flex gap-1">
                  <button
                    type="button"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(ref.id)}
                    className="flex-1 rounded-[8px] bg-[var(--danger)] py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                  >
                    削除する
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(null)}
                    className="flex-1 rounded-[8px] bg-black/70 py-1 text-[11px] font-semibold text-white"
                  >
                    やめる
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  aria-label={`${ref.name}の参考写真を削除`}
                  disabled={busy}
                  onClick={() => setConfirmDelete(ref.id)}
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white disabled:opacity-50"
                >
                  <Trash2 size={12} aria-hidden />
                </button>
              )}
            </li>
          );
        })}
        {preview && (
          <li className="relative">
            <img
              src={preview}
              alt="解析中の髪型参考写真"
              className="aspect-square w-full rounded-[var(--radius)] object-cover opacity-60"
            />
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-white">
              <Loader2 size={20} className="animate-spin drop-shadow" aria-hidden />
              <span className="text-[11px] font-semibold drop-shadow">髪型を解析中…</span>
            </span>
          </li>
        )}
        <li>
          <label
            aria-label="髪型の参考写真を追加する"
            aria-disabled={busy || undefined}
            className={`flex aspect-square w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius)] border border-dashed border-[var(--border)] text-[var(--dim)] ${busy ? "pointer-events-none opacity-50" : ""}`}
          >
            <input
              type="file"
              accept="image/*"
              aria-label="髪型の参考写真を選ぶ"
              disabled={busy}
              className="sr-only"
              onChange={onPick}
            />
            <ImagePlus size={22} aria-hidden />
            <span className="px-1 text-center text-[11px] font-semibold leading-tight">
              写真を追加
            </span>
          </label>
        </li>
      </ul>
      {localError && (
        <p role="alert" className="mt-2 text-sm font-semibold text-[var(--danger)]">
          {localError}
        </p>
      )}
      {selected && (
        <div className="mt-3">
          <label
            htmlFor="hairstyle-ref-name"
            className="mb-1.5 block text-sm font-semibold"
          >
            選択中の名前
          </label>
          <input
            id="hairstyle-ref-name"
            key={`${selected.id}-${selected.name}`}
            aria-label="選択中の髪型参考写真の名前"
            {...FIELDS.updateHairstyleRef.name}
            defaultValue={selected.name}
            disabled={busy || rename.isPending}
            onBlur={(e) => {
              const next = e.target.value.trim();
              if (next && next !== selected.name) {
                rename.mutate({ id: selected.id, name: next });
              }
            }}
            className="w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-base outline-none focus:border-[var(--link)]"
          />
          {selected.hairDesc && (
            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--dim)]">
              読み取った髪型：{selected.hairDesc}
            </p>
          )}
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]">
            参考写真からは長さ・分け目・束感・毛流れ・色味だけを再現するよ。その人の顔や体は持ち込まず、顔は保存アバターのまま変換するよ。
          </p>
        </div>
      )}
    </div>
  );
}

function SlotPicker({
  slot,
  items,
  equippedId,
  onEquip,
  onOpenItem,
  onCreated,
  onError,
}: {
  slot: Slot;
  items: Item[];
  equippedId: number | null;
  onEquip: (id: number | null) => void;
  onOpenItem: (id: number) => void;
  onCreated: (item: Item) => void;
  onError: (message: string) => void;
}) {
  const meta = SLOTS.find((s) => s.slot === slot);
  const [localError, setLocalError] = useState("");
  return (
    <div>
      <button
        type="button"
        onClick={() => onEquip(null)}
        aria-pressed={equippedId === null}
        className={`flex w-full items-center gap-3 rounded-[var(--radius)] border px-4 py-3.5 text-left ${
          equippedId === null ? "border-[var(--text)] bg-[var(--surface-alt)]" : "border-[var(--border)]"
        }`}
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black text-white">
          <SlotIcon slot={slot} />
        </span>
        <span className="flex-1">
          <span className="block font-semibold">
            {isAccessorySlot(slot) ? "なし" : `デフォルト（${meta?.defaultLabel}）`}
          </span>
          <span className="block text-sm text-[var(--dim)]">
            {isAccessorySlot(slot)
              ? "この小物なしで生成するよ"
              : "何も選ばない時はこれになるよ"}
          </span>
        </span>
        {equippedId === null && <Check size={20} aria-hidden />}
      </button>

      {items.length > 0 && (
        <ul className="mt-4 grid grid-cols-2 gap-3">
          {items.map((item) => (
            <li key={item.id} className="relative">
              <button
                type="button"
                onClick={() => onEquip(item.id)}
                aria-pressed={equippedId === item.id}
                aria-label={`${item.name || "アイテム"}を${isAccessorySlot(slot) ? "合わせる" : "着せる"}`}
                className={`block w-full overflow-hidden rounded-[var(--radius)] border-2 text-left ${
                  equippedId === item.id ? "border-[var(--text)]" : "border-transparent"
                }`}
              >
                <span className="relative block bg-[var(--surface-alt)]">
                  <img src={item.sourceUrl} alt="" className="aspect-square w-full object-cover" loading="lazy" />
                  {equippedId === item.id && (
                    <span className="absolute left-2 top-2 rounded-[8px] metal-dark px-2 py-0.5 text-xs font-semibold text-[var(--on-accent)]">
                      {isAccessorySlot(slot) ? "装着中" : "着用中"}
                    </span>
                  )}
                  {item.dimensionsText && (
                    <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-[8px] bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
                      <Ruler size={11} aria-hidden />寸法あり
                    </span>
                  )}
                </span>
                <span className="block bg-[var(--surface)] px-2.5 py-2">
                  <span className="block truncate text-sm font-semibold">{item.name || "名前未設定"}</span>
                  <span className="block truncate text-xs tabular-nums text-[var(--dim)]">
                    {[item.brand || null, yen(item.priceYen), item.sizeLabel ? `サイズ ${item.sizeLabel}` : null]
                      .filter(Boolean).join(" · ") || meta?.label}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => onOpenItem(item.id)}
                aria-label={`${item.name || "アイテム"}の詳細を開く`}
                className="absolute right-2 top-2 rounded-[8px] bg-black/60 px-2.5 py-1 text-xs font-semibold text-white"
              >
                詳細
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5">
        <AddItemButton
          big
          label={`新しい${meta?.label ?? "アイテム"}のスクショを追加`}
          categoryHint={slot}
          onCreated={onCreated}
          onError={(m) => {
            setLocalError(m);
            onError(m);
          }}
        />
      </div>
      {localError && (
        <p role="alert" className="mt-3 text-sm font-semibold text-[var(--danger)]">{localError}</p>
      )}
    </div>
  );
}

function ProfileForm({
  generating,
  profile,
  onChanged,
  onClose,
}: {
  generating: boolean;
  profile: Profile | null;
  onChanged: () => void;
  onClose?: () => void;
}) {
  const [height, setHeight] = useState(profile?.heightCm?.toString() ?? "");
  const [weight, setWeight] = useState(profile?.weightKg?.toString() ?? "");
  const [desc, setDesc] = useState(profile?.appearanceDesc ?? "");
  const [previews, setPreviews] = useState<string[]>([]);
  useEffect(() => () => previews.forEach(url => URL.revokeObjectURL(url)), [previews]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const photos = profile?.photos ?? [];

  const uploadPhotos = useMutation({
    mutationFn: async (files: File[]) => {
      const images = await Promise.all(files.map(prepareImage));
      return api.uploadProfilePhotos({ images });
    },
    onSuccess: (data) => {
      setDesc(data.profile.appearanceDesc ?? "");
      setPreviews([]);
      setNotice(`写真${data.profile.photos.length}枚で特徴を更新したよ。下のテキストを確認してね`);
      setError("");
      onChanged();
    },
    onError: (e) => {
      setPreviews([]);
      setError(errText(e));
    },
  });

  const deletePhoto = useMutation({
    mutationFn: (id: number) => api.deleteProfilePhoto({ id }),
    onSuccess: () => {
      setError("");
      onChanged();
    },
    onError: (e) => setError(errText(e)),
  });

  const saveProfile = async () =>
    api.updateProfile({
      heightCm: height.trim() ? Number(height) : null,
      weightKg: weight.trim() ? Number(weight) : null,
      appearanceDesc: desc,
    });

  const save = useMutation({
    mutationFn: saveProfile,
    onSuccess: () => {
      setError("");
      onChanged();
      onClose?.();
    },
    onError: (e) => setError(errText(e)),
  });

  const generate = useMutation({
    mutationFn: async () => {
      await saveProfile();
      return api.requestAvatarGeneration({});
    },
    onSuccess: () => {
      setError("");
      onChanged();
      onClose?.();
    },
    onError: (e) => {
      setError(errText(e));
      onChanged();
    },
  });

  const onPickPhotos = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    if (photos.length + files.length > 8) {
      setError(`写真は最大8枚までだよ。今${photos.length}枚あるから、あと${8 - photos.length}枚まで追加できるよ`);
      return;
    }
    setPreviews(files.map((f) => URL.createObjectURL(f)));
    setNotice("");
    setError("");
    uploadPhotos.mutate(files);
  };

  const busy = generating || uploadPhotos.isPending || deletePhoto.isPending || save.isPending || generate.isPending;

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="font-semibold">自分の写真（{photos.length}/8枚）</p>
        <p className="text-xs text-[var(--dim)]">多いほど顔が似るよ</p>
      </div>
      <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
        正面・斜め・横顔・笑顔など、角度や表情が違う写真を複数入れると精度が上がるよ。一度に複数選択できるよ。
      </p>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {photos.map((photo, i) => (
          <div key={photo.id} className="relative">
            <img
              src={photo.url}
              alt={`登録した自分の写真${i + 1}`}
              className="aspect-square w-full rounded-[var(--radius)] object-cover"
            />
            <button
              type="button"
              aria-label={`写真${i + 1}を削除`}
              onClick={() => deletePhoto.mutate(photo.id)}
              disabled={busy}
              className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-white disabled:opacity-50"
            >
              <X size={13} aria-hidden />
            </button>
          </div>
        ))}
        {previews.map((src, i) => (
          <div key={`preview-${i}`} className="relative">
            <img src={src} alt="解析中の写真" className="aspect-square w-full rounded-[var(--radius)] object-cover opacity-60" />
            <span className="absolute inset-0 flex items-center justify-center">
              <Loader2 size={20} className="animate-spin text-white drop-shadow" aria-hidden />
            </span>
          </div>
        ))}
        {photos.length + previews.length < 8 && (
          <label
            aria-label="写真を追加する（複数選択可）"
            aria-disabled={busy || undefined}
            className={`flex aspect-square w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius)] border border-dashed border-[var(--border)] text-[var(--dim)] ${busy ? "pointer-events-none opacity-50" : ""}`}
          >
            <input
              type="file"
              accept="image/*"
              multiple
              aria-label="自分の写真を選ぶ（複数選択可）"
              disabled={busy}
              className="sr-only"
              onChange={onPickPhotos}
            />
            <Camera size={22} aria-hidden />
            <span className="text-[11px] font-semibold">追加</span>
          </label>
        )}
      </div>
      {uploadPhotos.isPending && (
        <p className="pulse-soft mt-2 text-sm font-semibold text-[var(--dim)]">
          写真をまとめて解析中…顔の特徴を照合してるよ
        </p>
      )}
      {notice && <p className="mt-2 text-sm font-semibold text-[var(--dim)]">{notice}</p>}

      <div className="mt-5 grid grid-cols-2 gap-3">
        <div>
          <FieldLabel htmlFor="height">身長（cm）</FieldLabel>
          <input
            id="height"
            {...FIELDS.updateProfile.heightCm}
            inputMode="decimal"
            placeholder="177"
            value={height}
            onChange={(e) => setHeight(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <FieldLabel htmlFor="weight">体重（kg）</FieldLabel>
          <input
            id="weight"
            {...FIELDS.updateProfile.weightKg}
            inputMode="decimal"
            placeholder="55"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>
      <p className="mt-1.5 text-xs text-[var(--dim)]">
        体型と、服の着丈がどこまで来るかの再現に使うよ
      </p>

      <div className="mt-5">
        <FieldLabel htmlFor="appearance">見た目の特徴（生成用テキスト）</FieldLabel>
        <textarea
          id="appearance"
          {...FIELDS.updateProfile.appearanceDesc}
          rows={5}
          placeholder="写真を登録すると自動で入るよ。髪型や顔の特徴を英語で書き足すと似せやすくなる"
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          className={`${inputClass} leading-relaxed`}
        />
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]">
          髪型と骨格は上の設定から選べるよ。ここは顔の特徴の微調整用だよ
        </p>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm font-semibold text-[var(--danger)]">{error}</p>
      )}

      <button
        type="button"
        onClick={() => generate.mutate()}
        disabled={busy || !desc.trim() || photos.length === 0}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-[var(--radius)] metal-dark py-4 font-semibold text-[var(--on-accent)] disabled:opacity-40"
      >
        {generate.isPending ? (
          <><Loader2 size={18} className="animate-spin" aria-hidden />生成を開始中…</>
        ) : (
          <><Sparkles size={18} aria-hidden />保存してアバター生成（髪型・骨格を反映）</>
        )}
      </button>
      <button
        type="button"
        onClick={() => save.mutate()}
        disabled={busy}
        className="mt-2 w-full rounded-[var(--radius)] border border-[var(--border)] py-3 font-semibold disabled:opacity-40"
      >
        保存だけする
      </button>
    </div>
  );
}

const INFO_STATUS_LABEL: Record<Item["infoStatus"], string> = {
  unknown: "寸法はまだ調べてないよ",
  from_screenshot: "寸法はスクショから読み取ったよ",
  found: "寸法は検索で見つけたよ",
  not_found: "検索したけど寸法が見つからなかったよ。検索ワードを直して再検索するか、手入力してね",
  manual: "寸法は手入力だよ",
};

function ItemDetail({
  item,
  selection,
  jobs,
  onChanged,
  onEquip,
  onDeleted,
}: {
  item: Item;
  selection: Selection;
  jobs: Job[];
  onChanged: () => void;
  onEquip: (slot: Slot) => void;
  onDeleted: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [brand, setBrand] = useState(item.brand);
  const [price, setPrice] = useState(item.priceYen?.toString() ?? "");
  const [size, setSize] = useState(item.sizeLabel);
  const [memo, setMemo] = useState(item.memo);
  const [desc, setDesc] = useState(item.garmentDesc);
  const [dimensions, setDimensions] = useState(item.dimensionsText);
  const [searchQuery, setSearchQuery] = useState(item.searchQuery);
  const [dimensionSourceUrl, setDimensionSourceUrl] = useState(item.dimensionSourceUrl);
  const [category, setCategory] = useState<Item["category"]>(item.category);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const slot: Slot | null =
    SLOTS.some(({ slot: s }) => s === category) ? (category as Slot) : null;
  const isEquipped = slot !== null &&
    selection[SLOTS.find((s) => s.slot === slot)?.key ?? "topsId"] === item.id;

  const update = useMutation({
    mutationFn: (patch: Parameters<typeof api.updateItem>[0]) => api.updateItem(patch),
    onSuccess: () => {
      setError("");
      onChanged();
    },
    onError: (e) => setError(errText(e)),
  });

  const search = useMutation({
    mutationFn: async () => {
      const query = size !== item.sizeLabel && searchQuery === item.searchQuery ? "" : searchQuery.trim();
      await api.updateItem({ id: item.id, brand, name, sizeLabel: size, searchQuery: query });
      return api.searchItemDimensions({ id: item.id, query: query || undefined });
    },
    onSuccess: (data) => {
      setDimensions(data.item.dimensionsText);
      setSearchQuery(data.item.searchQuery);
      setDimensionSourceUrl(data.item.dimensionSourceUrl);
      setError("");
      onChanged();
    },
    onError: (e) => setError(errText(e)),
  });

  const tryOnPending = jobs.some(
    (j) => j.kind === "tryon" && j.itemId === item.id && j.status === "pending",
  );
  const tryOn = useMutation({
    mutationFn: () => api.requestTryOn({ id: item.id }),
    onSuccess: () => {
      setError("");
      onChanged();
    },
    onError: (e) => setError(errText(e)),
  });

  const remove = useMutation({
    mutationFn: () => api.deleteItem({ id: item.id }),
    onSuccess: onDeleted,
    onError: (e) => setError(errText(e)),
  });

  const saveFields = () =>
    update.mutate({
      id: item.id,
      name,
      brand,
      priceYen: price.trim() ? Number(price.replace(/[^\d]/g, "")) : null,
      sizeLabel: size,
      memo,
      garmentDesc: desc,
      dimensionsText: dimensions,
      searchQuery,
      dimensionSourceUrl,
      category,
    }, { onSuccess: ({item: saved}) => {
      setDimensions(saved.dimensionsText);
      setDimensionSourceUrl(saved.dimensionSourceUrl);
      setSearchQuery(saved.searchQuery);
    }});

  return (
    <div>
      <div className="relative overflow-hidden rounded-[var(--radius)] bg-[var(--surface-alt)]">
        <img
          src={item.sourceUrl}
          alt="元の商品スクリーンショット"
          className="max-h-80 w-full object-contain"
        />
        <span className="absolute left-3 top-3 rounded-[8px] bg-black/60 px-2.5 py-1 text-xs font-semibold text-white">
          {CATEGORY_LABEL[item.category]}
        </span>
      </div>

      {item.resultUrl && (
        <div className="mt-4 overflow-hidden rounded-[var(--radius)] bg-[var(--surface-alt)]">
          <img
            src={item.resultUrl}
            alt={`${item.name || "アイテム"}の試着イメージ`}
            className="max-h-[480px] w-full object-contain"
          />
        </div>
      )}
      <button
        type="button"
        onClick={() => tryOn.mutate()}
        disabled={tryOn.isPending || tryOnPending}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] py-3.5 font-semibold disabled:opacity-50"
      >
        {tryOn.isPending || tryOnPending ? (
          <><Loader2 size={18} className="animate-spin" aria-hidden />写真を参照して試着生成中…数分かかるよ</>
        ) : (
          <><Sparkles size={18} aria-hidden />{item.resultUrl ? "単品試着を再生成" : "このアイテムだけで試着生成"}</>
        )}
      </button>

      {slot && (
        <button
          type="button"
          onClick={() => onEquip(slot)}
          disabled={isEquipped}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-[var(--radius)] metal-dark py-3.5 font-semibold text-[var(--on-accent)] disabled:opacity-50"
        >
          <SlotIcon slot={slot} size={18} />
          {isEquipped
            ? isAccessorySlot(slot) ? "装着中だよ" : "着用中だよ"
            : isAccessorySlot(slot)
              ? `${CATEGORY_LABEL[slot]}をコーデに合わせる`
              : `${CATEGORY_LABEL[slot]}スロットに着せる`}
        </button>
      )}

      <div className="mt-6 rounded-[var(--radius)] border border-[var(--border)] px-4 py-4">
        <p className="flex items-center gap-1.5 font-semibold">
          <Ruler size={17} aria-hidden />
          寸法
        </p>
        <p className="mt-1 text-sm text-[var(--dim)]">{INFO_STATUS_LABEL[item.infoStatus]}</p>
        <div className="mt-3">
          <FieldLabel htmlFor="detail-dimensions">寸法メモ（生成に反映されるよ）</FieldLabel>
          <textarea
            id="detail-dimensions"
            {...FIELDS.updateItem.dimensionsText}
            rows={2}
            placeholder={
              category === "bag"
                ? "例：縦25cm / 横35cm / マチ12cm / ショルダー110cm"
                : category === "necklace"
                  ? "例：チェーン45cm / ペンダント縦2cm×横1.5cm"
                  : category === "cap"
                    ? "例：頭囲57〜59cm / つば7cm"
                    : category === "eyewear"
                      ? "例：レンズ幅52mm / ブリッジ20mm / テンプル145mm / 全幅140mm"
                      : "例：L 着丈72cm / 身幅58.5cm / 肩幅54cm / 袖丈55cm"
            }
            value={dimensions}
            onChange={(e) => setDimensions(e.target.value)}
            className={`${inputClass} leading-relaxed`}
          />
        </div>
        <div className="mt-3">
          <FieldLabel htmlFor="detail-search-query">検索ワード（ブランド名＋商品名＋サイズ）</FieldLabel>
          <input
            id="detail-search-query"
            {...FIELDS.searchItemDimensions.query}
            placeholder="例：UNIQLO エアリズムコットンオーバーサイズT L"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={inputClass}
          />
        </div>
        <button
          type="button"
          onClick={() => search.mutate()}
          disabled={search.isPending}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] py-3 font-semibold disabled:opacity-50"
        >
          {search.isPending ? (
            <><Loader2 size={17} className="animate-spin" aria-hidden />検索して寸法を調べてるよ…</>
          ) : (
            <><Search size={17} aria-hidden />検索して寸法を取得</>
          )}
        </button>
        <div className="mt-3">
          <FieldLabel htmlFor="detail-dimension-source">寸法の出典URL</FieldLabel>
          <input
            id="detail-dimension-source"
            {...FIELDS.updateItem.dimensionSourceUrl}
            placeholder="https://…（サイズ表のページ）"
            value={dimensionSourceUrl}
            onChange={(e) => setDimensionSourceUrl(e.target.value)}
            className={inputClass}
          />
          {item.dimensionSourceUrl && (
            <a
              href={item.dimensionSourceUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 flex items-center gap-1 text-sm font-semibold text-[var(--link)] underline-offset-2 hover:underline"
            >
              <ExternalLink size={13} className="shrink-0" aria-hidden />
              <span className="truncate">出典ページを開く</span>
            </a>
          )}
        </div>
        {item.sources.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {item.sources.map((source) => (
              <li key={source.url}>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 text-sm font-semibold text-[var(--link)] underline-offset-2 hover:underline"
                >
                  <ExternalLink size={13} className="shrink-0" aria-hidden />
                  <span className="truncate">{source.title}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-5 flex items-center gap-2">
        <div className="grid flex-1 grid-cols-3 gap-2" role="group" aria-label="ステータス">
          {(Object.keys(STATUS_LABEL) as Status[]).map((status) => (
            <button
              key={status}
              type="button"
              aria-pressed={item.status === status}
              onClick={() => update.mutate({ id: item.id, status })}
              className={`rounded-[var(--radius)] py-2.5 text-sm font-semibold ${
                item.status === status
                  ? status === "bought"
                    ? "metal-dark text-[var(--on-accent)]"
                    : status === "passed"
                      ? "bg-[var(--dim)] text-white"
                      : "metal-dark text-[var(--on-accent)]"
                  : "border border-[var(--border)] text-[var(--dim)]"
              }`}
            >
              {STATUS_LABEL[status]}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label={item.favorite ? "お気に入りから外す" : "お気に入りにする"}
          aria-pressed={item.favorite}
          onClick={() => update.mutate({ id: item.id, favorite: !item.favorite })}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border)]"
        >
          <Star
            size={20}
            className={item.favorite ? "fill-[var(--text)] text-[var(--text)]" : "text-[var(--dim)]"}
            aria-hidden
          />
        </button>
      </div>

      <div className="mt-5">
        <FieldLabel htmlFor="detail-name">アイテム名</FieldLabel>
        <input id="detail-name" {...FIELDS.updateItem.name} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <FieldLabel htmlFor="detail-brand">ブランド</FieldLabel>
          <input id="detail-brand" {...FIELDS.updateItem.brand} value={brand} onChange={(e) => setBrand(e.target.value)} className={inputClass} />
        </div>
        <div>
          <FieldLabel htmlFor="detail-category">カテゴリ（スロット）</FieldLabel>
          <select
            id="detail-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as Item["category"])}
            className={inputClass}
          >
            {(Object.keys(CATEGORY_LABEL) as Item["category"][]).map((c) => (
              <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>
            ))}
          </select>
        </div>
        <div>
          <FieldLabel htmlFor="detail-price">価格（円）</FieldLabel>
          <input
            id="detail-price"
            inputMode="numeric"
            placeholder="4500"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <FieldLabel htmlFor="detail-size">サイズ</FieldLabel>
          <input
            id="detail-size"
            {...FIELDS.updateItem.sizeLabel}
            placeholder="M / L / 48 など"
            value={size}
            onChange={(e) => setSize(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>
      <div className="mt-3">
        <FieldLabel htmlFor="detail-memo">メモ</FieldLabel>
        <textarea
          id="detail-memo"
          {...FIELDS.updateItem.memo}
          rows={2}
          placeholder="メルカリのリンクや、気になってるポイントなど"
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          className={`${inputClass} leading-relaxed`}
        />
      </div>
      <div className="mt-3">
        <FieldLabel htmlFor="detail-desc">アイテムの特徴（生成用テキスト）</FieldLabel>
        <textarea
          id="detail-desc"
          {...FIELDS.updateItem.garmentDesc}
          rows={4}
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          className={`${inputClass} leading-relaxed`}
        />
      </div>
      <p className="mt-2 text-xs text-[var(--dim)]">
        {new Date(item.createdAt).toLocaleDateString("ja-JP", {
          year: "numeric", month: "long", day: "numeric",
        })}に追加
      </p>

      {error && (
        <p role="alert" className="mt-3 text-sm font-semibold text-[var(--danger)]">{error}</p>
      )}

      <button
        type="button"
        onClick={saveFields}
        disabled={update.isPending}
        className="mt-5 w-full rounded-[var(--radius)] metal-dark py-4 font-semibold text-[var(--on-accent)] disabled:opacity-40"
      >
        変更を保存
      </button>

      {confirmDelete ? (
        <div className="mt-4 rounded-[var(--radius)] border border-[var(--border)] px-4 py-4 text-center">
          <p className="font-semibold">このアイテムを削除する？</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] py-2.5 font-semibold"
            >
              やめる
            </button>
            <button
              type="button"
              onClick={() => remove.mutate()}
              disabled={remove.isPending}
              className="rounded-[var(--radius)] bg-[var(--danger)] py-2.5 font-semibold text-white disabled:opacity-50"
            >
              削除する
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          className="mt-3 flex w-full items-center justify-center gap-1.5 py-2 text-sm font-semibold text-[var(--danger)]"
        >
          <Trash2 size={15} aria-hidden />
          アイテムを削除
        </button>
      )}
    </div>
  );
}
