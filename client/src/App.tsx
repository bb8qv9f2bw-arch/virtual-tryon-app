import { HairstyleIcon, type HairstyleId } from "./HairstyleIcon";
import { RoomHeader, SampleStage, SetupHero, Hanger } from "./RoomIntro";
import { ANGLES, EMPTY_VIEWS, GenerationProgress, Turntable, type Angle, type Views } from "./Studio";
import {
  CATEGORY_LABEL,
  SLOTS,
  SlotIcon,
  isAccessorySlot,
  yen,
  Garment,
  OutfitRails,
  CategoryBar,
  WardrobeGrid,
  type Slot,
  type Filter,
} from "./Wardrobe";
import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Camera,
  Check,
  ExternalLink,
  ImagePlus,
  Loader2,
  Lock,
  LockOpen,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Ruler,
  ScanFace,
  Search,
  Shirt,
  Sparkles,
  Star,
  SlidersHorizontal,
  Trash2,
  User,
  X,
  ChevronDown,
  ArrowUp,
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
import { GlassLens } from "./components/liquid-glass/glass-lens";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Profile = NonNullable<State["profile"]>;
type Item = State["items"][number];
type Selection = State["selection"];
type Status = Item["status"];
type Job = State["jobs"][number];
type HairstyleRef = State["hairstyleRefs"][number];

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
  /[^\x00-\x7F]/.test(message) ? undefined : "処理できませんでした。もう一度お試しください。",
);

const STATUS_LABEL: Record<Status, string> = {
  considering: "検討中",
  bought: "買った",
  passed: "見送り",
};

function errText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return /[^\x00-\x7F]/.test(message) ? message : "処理できませんでした。もう一度お試しください。";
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
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.87));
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
    throw new Error("この画像を読み込めませんでした。PNGまたはJPEGを選んでください。");
  }
}

export function App() {
  const queryClient = useQueryClient();
  const state = useQuery({
    queryKey: ["state"],
    queryFn: () => api.getState({}),
  });
  const [pollInterrupted, setPollInterrupted] = useState(false);
  const jobSignature = JSON.stringify(state.data?.jobs);
  const tracking = state.data?.jobs.some((j) => j.status === "pending" || j.status === "queued");
  useEffect(() => {
    if (!tracking) {
      setPollInterrupted(false);
      return;
    }
    let disposed = false;
    let checking = false;
    const timer = window.setInterval(async () => {
      if (checking || document.hidden) return;
      checking = true;
      try {
        const response = await api.getProgress({});
        if (disposed) return;
        setPollInterrupted(false);
        if (JSON.stringify(response.jobs) !== jobSignature) {
          await queryClient.invalidateQueries({ queryKey: ["state"] });
        }
      } catch {
        // Show a non-blocking notice and keep the next poll scheduled.
        if (!disposed) setPollInterrupted(true);
      } finally {
        checking = false;
      }
    }, 4000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [tracking, jobSignature, queryClient]);
  const [historyId, setHistoryId] = useState<number | null>(null);
  const [viewerVersion, resetViewer] = useState(0);
  useEffect(() => {
    if (!tracking) return;
    const refresh = () => {
      if (!document.hidden) void queryClient.invalidateQueries({ queryKey: ["state"] });
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [tracking, queryClient]);

  const [tab, setTab] = useState<"dress" | "custom">("dress");
  const [sheet, setSheet] = useState<Slot | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [wardrobeTab, setWardrobeTab] = useState<Filter>("all");
  const [dressSubTab, setDressSubTab] = useState<"wardrobe" | "history">("wardrobe");

  const [dismissedJobId, setDismissedJobId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [confirmDeleteRender, setConfirmDeleteRender] = useState<number | null>(null);
  const [dismissedPreviewKey, setDismissedPreviewKey] = useState("");
  const [addingHair, setAddingHair] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });

  const profile = state.data?.profile ?? null;
  const items = state.data?.items ?? [];
  const renders = state.data?.renders ?? [];
  const selection: Selection = state.data?.selection ?? {
    outerId: null,
    topsId: null,
    bottomsId: null,
    shoesId: null,
    bagId: null,
    necklaceId: null,
    capId: null,
    eyewearId: null,
  };
  const hasAvatarBase = Boolean(profile?.appearanceDesc?.trim());
  const detailItem = items.find((i) => i.id === detailId) ?? null;
  const equipped = (slot: Slot): Item | null => {
    const id = selection[SLOTS.find((s) => s.slot === slot)?.key ?? "topsId"];
    return items.find((i) => i.id === id) ?? null;
  };
  const jobs = state.data?.jobs ?? [];
  const pendingJob =
    jobs.find((j) => j.status === "pending") ?? jobs.find((j) => j.status === "queued") ?? null;
  const queuedJob = jobs.find((j) => j.status === "queued") ?? null;
  const latestFailedJob = jobs[0]?.status === "failed" && jobs[0].id !== dismissedJobId ? jobs[0] : null;
  const hasSavedAvatar = Boolean(profile && ANGLES.some(({ angle }) => profile.savedAvatarViews[angle]));
  const savedMissing = profile ? missingAngles(profile.savedAvatarViews) : [];
  const history = renders.find((r) => r.id === historyId);
  const historyAvailable =
    history &&
    SLOTS.every(
      ({ slot, key }) =>
        history[key] === null || items.some((i) => i.id === history[key] && i.category === slot),
    );
  const matchedRender = renders.find((r) => r.current && sameSelection(r, selection)) ?? null;
  const defaultSelection = isDefaultSelection(selection);
  const stageViews: Views = history
    ? history.views
    : matchedRender
      ? matchedRender.views
      : hasSavedAvatar && profile
        ? profile.savedAvatarViews
        : (profile?.avatarViews ?? EMPTY_VIEWS);
  const avatarViews: Views = profile?.avatarViews ?? EMPTY_VIEWS;
  const avatarMissing = missingAngles(avatarViews);
  const currentIsSaved =
    hasSavedAvatar &&
    profile != null &&
    ANGLES.every(({ angle }) => profile.avatarViews[angle] === profile.savedAvatarViews[angle]);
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
      (profile.hairstyle === "photo" && profile.hairstyleRefId !== profile.savedHairstyleRefId) ||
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
          (profile.hairstyle !== "custom" || v.hairstyleCustom.trim() === profile.hairstyleCustom.trim()) &&
          v.hairstyleRefId === (profile.hairstyle === "photo" ? profile.hairstyleRefId : null) &&
          v.skeletonType === profile.skeletonType &&
          v.shoulderWidth === profile.shoulderWidth &&
          v.neckLength === profile.neckLength &&
          v.legLength === profile.legLength,
      )) ||
    null;
  const variationJob =
    jobs.find(
      (j) => j.kind === "variation" && j.variationId === matchingVariation?.id && j.status === "pending",
    ) ?? null;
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
        v.hairstyleRefId === (profile.savedHairstyle === "photo" ? profile.savedHairstyleRefId : null) &&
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
      return invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const equip = (slot: Slot, itemId: number | null) => {
    const key = SLOTS.find((s) => s.slot === slot)?.key;
    if (!key) return;
    setHistoryId(null);
    setConfirmDeleteRender(null);
    setNotice("");
    setSelection.mutate({ ...selection, [key]: itemId });
  };

  // Generation runs asynchronously with the registered photos as identity
  // references; views appear one by one as the job saves them (polled).
  const requestOutfit = useMutation({
    mutationFn: (forceNew: boolean) => api.requestRenderGeneration({ selection, forceNew }),
    onSuccess: () => {
      setError("");
      setHistoryId(null);
      resetViewer((v) => v + 1);
      setNotice("");
      return invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const requestAvatar = useMutation({
    mutationFn: () => api.requestAvatarGeneration({}),
    onSuccess: () => {
      setError("");
      resetViewer((v) => v + 1);
      setNotice("");
      return invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const requestSavedFill = useMutation({
    mutationFn: () => api.requestSavedAvatarFill({}),
    onSuccess: () => {
      setError("");
      setNotice("");
      return invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const requestVariation = useMutation({
    mutationFn: () => api.requestAvatarVariation({}),
    onSuccess: (data) => {
      setError("");
      setDismissedPreviewKey("");
      setNotice(data.cached ? "保存済みのプレビューを確認してください" : "");
      return invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const confirmVariation = useMutation({
    mutationFn: (variationId: number) => api.confirmVariation({ variationId }),
    onSuccess: (data) => {
      setError("");
      setNotice(data.profile.appliedVariationId ? "" : "保存アバターに反映しました");
      return invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const cancelJob = useMutation({
    mutationFn: (jobId: number) => api.cancelGenerationJob({ jobId }),
    onSuccess: () => {
      setNotice("");
      return invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const updateProfilePatch = useMutation({
    mutationFn: (patch: Parameters<typeof api.updateProfile>[0]) => api.updateProfile(patch),
    onSuccess: () => {
      setError("");
      return invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const saveAvatar = useMutation({
    mutationFn: () => api.saveAvatar({}),
    onSuccess: () => {
      setError("");
      setNotice("アバターを保存しました。次の試着から顔と体型が固定されます。");
      return invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const removeSavedAvatar = useMutation({
    mutationFn: () => api.removeSavedAvatar({}),
    onSuccess: () => {
      setError("");
      setNotice("保存を解除しました。次の試着から登録写真を使います。");
      return invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const deleteRender = useMutation({
    mutationFn: (id: number) => api.deleteRender({ id }),
    onSuccess: (_data, id) => {
      setConfirmDeleteRender(null);
      if (id === historyId) setHistoryId(null);
      return invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const requestHistoryRegen = useMutation({
    mutationFn: (sel: Selection) => api.requestRenderGeneration({ selection: sel, forceNew: true }),
    onSuccess: () => {
      setError("");
      setHistoryId(null);
      resetViewer((v) => v + 1);
      return invalidate();
    },
    onError: (e) => setError(errText(e)),
  });

  const busy =
    Boolean(pendingJob) ||
    setSelection.isPending ||
    requestHistoryRegen.isPending ||
    cancelJob.isPending ||
    requestOutfit.isPending ||
    requestAvatar.isPending ||
    requestSavedFill.isPending ||
    requestVariation.isPending ||
    confirmVariation.isPending ||
    saveAvatar.isPending ||
    removeSavedAvatar.isPending ||
    updateProfilePatch.isPending;

  const progress = !pendingJob
    ? null
    : pendingJob.status === "queued"
      ? "アバターの完成後に試着を開始します"
      : pendingJob.kind === "tryon"
        ? "登録写真を使って試着中"
        : pendingJob.kind === "variation"
          ? "顔を固定して髪型・体型を変換中"
          : pendingJob.kind === "saved-avatar"
            ? queuedJob
              ? "試着用のアバターを準備中"
              : "アバターの向きを追加中"
            : pendingJob.kind === "avatar"
              ? "アバターを生成中"
              : "試着画像を生成中";
  const counts =
    pendingJob?.status === "pending"
      ? { done: pendingJob.savedAngles.length, total: pendingJob.expectedCount }
      : null;
  // Announce a completed job once, even if another tab originally started it.
  const previousJob = useRef<number | undefined>(undefined);
  useEffect(() => {
    const finished = jobs.find((j) => j.id === previousJob.current && j.status === "done");
    previousJob.current = pendingJob?.id;
    if (!pendingJob && finished && (finished.kind === "render" || finished.kind === "avatar")) {
      setNotice(
        finished.kind === "render"
          ? "試着画像が完成しました。"
          : "アバターが完成しました。保存すると試着に使えます。",
      );
    }
  }, [jobs, pendingJob]);
  const firstSetup = avatarMissing.length === 12 && !hasSavedAvatar;
  const openProfile = () => {
    setTab("custom");
    setShowProfile(true);
    requestAnimationFrame(() => document.getElementById("self-profile")?.scrollIntoView({ block: "start" }));
  };
  const goToLook = () => {
    const target = document.getElementById("outfit");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  };
  const feedback = (
    <>
      {tracking && pollInterrupted && (
        <p role="status" className="studio-note">
          進捗を取得できませんでした。自動で再確認します。
        </p>
      )}
      {latestFailedJob && !pendingJob && (
        <div className="job-failure">
          <p role="alert">{latestFailedJob.error || "生成できませんでした。もう一度お試しください。"}</p>
          <button
            type="button"
            aria-label="失敗メッセージを閉じる"
            onClick={() => setDismissedJobId(latestFailedJob.id)}
          >
            <X size={16} aria-hidden />
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="operation-error">
          {error}
        </p>
      )}
      {notice && !busy && (
        <p className="studio-note operation-note" role="status">
          {notice}
        </p>
      )}
    </>
  );
  const cancel = pendingJob && (
    <button
      type="button"
      className="quiet-action"
      disabled={cancelJob.isPending}
      onClick={() => cancelJob.mutate(pendingJob.id)}
    >
      {cancelJob.isPending ? "キャンセル中…" : "生成をキャンセル"}
    </button>
  );
  const visibleItems = items.filter((i) =>
    wardrobeTab === "all"
      ? true
      : wardrobeTab === "other"
        ? !SLOTS.some(({ slot }) => slot === i.category)
        : i.category === wardrobeTab,
  );

  return (
    <div className="room">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <RoomHeader
        tab={tab}
        profile={profile}
        onProfile={openProfile}
        onChange={(value) => {
          setTab(value);
          setNotice("");
          setConfirmRemove(false);
          setAddingHair(false);
        }}
      />
      <main className="room-main">
        {state.isError && state.data && (
          <div className="job-failure">
            <p role="alert">最新の情報を取得できませんでした。前回の内容を表示中です。</p>
            <button
              type="button"
              disabled={state.isFetching}
              aria-label="最新の情報に更新"
              onClick={() => state.refetch()}
            >
              <RefreshCw size={18} aria-hidden />
            </button>
          </div>
        )}
        {state.isPending ? (
          <div role="status" className="flex items-center justify-center gap-2 py-24 text-[var(--dim)]">
            <Loader2 size={20} className="animate-spin" aria-hidden />
            読み込み中…
          </div>
        ) : state.isError && !state.data ? (
          <div className="py-24 text-center">
            <p className="text-[var(--dim)]">読み込めませんでした。</p>
            <button
              type="button"
              onClick={() => state.refetch()}
              className="mt-4 rounded-[var(--radius)] metal-dark px-5 py-2 font-semibold text-[var(--on-accent)]"
            >
              もう一度読み込む
            </button>
          </div>
        ) : tab === "custom" ? (
          <div className="workspace editor tab-in" data-setup={(firstSetup && !pendingJob) || undefined}>
            <section className="viewer editor-viewer" aria-label="アバターカスタム" id="custom-viewer">
              {firstSetup && !pendingJob ? (
                <SampleStage />
              ) : (
                <Turntable
                  key={previewVariation?.id ?? "base"}
                  views={previewVariation?.views ?? avatarViews}
                  resetVersion={viewerVersion}
                  generating={!!pendingJob}
                  badge={
                    progress ||
                    (previewVariation
                      ? "変更後のプレビュー"
                      : currentIsSaved
                        ? null
                        : hasSavedAvatar
                          ? "未保存のアバター"
                          : avatarPartial
                            ? `残り${avatarMissing.length}方向が未生成です`
                            : null)
                  }
                  emptyText="正面の画像ができたら、ここに表示します。"
                  progress={counts}
                />
              )}
              {feedback}
              {(!previewVariation || !variationJob) && cancel}
              {!firstSetup && !previewVariation && (
                <>
                  {!currentIsSaved && (
                    <button
                      type="button"
                      onClick={() => saveAvatar.mutate()}
                      disabled={busy || !avatarViews.front}
                      className="ts-button metal-dark"
                    >
                      <Lock size={17} aria-hidden />
                      {hasSavedAvatar ? "このアバターで上書き保存" : "このアバターを保存"}
                    </button>
                  )}
                  {hasSavedAvatar && savedMissing.length > 0 && (
                    <button
                      type="button"
                      onClick={() => requestSavedFill.mutate()}
                      disabled={busy}
                      className="ts-button secondary"
                    >
                      <RotateCw size={17} aria-hidden />
                      残り{savedMissing.length}方向を生成
                    </button>
                  )}
                  {currentIsSaved && !settingsChanged && (
                    <button
                      type="button"
                      className="ts-button metal-dark"
                      onClick={() => {
                        setTab("dress");
                        setNotice("");
                      }}
                    >
                      <Hanger />
                      着せ替えへ
                    </button>
                  )}
                </>
              )}
            </section>
            <section className="editor-tools" aria-label="アバター設定">
              <div className="editor-heading">
                <h2>{firstSetup ? "写真を登録" : "アバター設定"}</h2>
                {hasSavedAvatar && profile?.savedAvatarAt && (
                  <span className="saved">
                    <Lock size={13} aria-hidden />
                    {new Date(profile.savedAvatarAt).toLocaleDateString("ja-JP")} 保存
                  </span>
                )}
              </div>
              {!firstSetup && (
                <p className="editor-summary">
                  {hasSavedAvatar && profile
                    ? `保存中の髪型は「${hairstyleLabel(profile.savedHairstyle, profile.savedHairstyleRefName)}」。顔を固定したまま、髪型や体型を変更できます。`
                    : "アバターを保存すると、次の試着でも同じ顔と体型を使えます。"}
                </p>
              )}
              <div id="self-profile" className="profile-block">
                {!firstSetup && (
                  <button
                    type="button"
                    className="fold-toggle"
                    aria-expanded={showProfile}
                    aria-controls="photo-fields"
                    onClick={() => setShowProfile((v) => !v)}
                  >
                    <User size={18} aria-hidden />
                    写真とプロフィール<span>写真{profile?.photos.length ?? 0}枚</span>
                    <ChevronDown size={18} aria-hidden />
                  </button>
                )}
                <div id="photo-fields" hidden={!firstSetup && !showProfile}>
                  <ProfileForm
                    generating={busy}
                    profile={profile}
                    onChanged={invalidate}
                    onGenerated={() =>
                      requestAnimationFrame(() =>
                        document.getElementById("custom-viewer")?.scrollIntoView({ block: "start" }),
                      )
                    }
                  />
                </div>
              </div>
              {profile && (
                <>
                  <div className="editor-section">
                    <h3>髪型</h3>
                    <div className="hair-grid" role="group" aria-label="髪型を選ぶ">
                      {HAIRSTYLES.map(({ id, label }) => (
                        <button
                          type="button"
                          key={id}
                          aria-pressed={profile.hairstyle === id}
                          disabled={busy}
                          onClick={() => {
                            setAddingHair(id === "photo");
                            if (id === "photo") {
                              const ref =
                                hairstyleRefs.find((r) => r.id === profile.hairstyleRefId) ??
                                hairstyleRefs[0];
                              if (ref) {
                                updateProfilePatch.mutate({
                                  hairstyle: "photo",
                                  hairstyleRefId: ref.id,
                                });
                              } else {
                                requestAnimationFrame(() =>
                                  document
                                    .getElementById("hairstyle-photo")
                                    ?.scrollIntoView({ block: "nearest" }),
                                );
                              }
                              return;
                            }
                            updateProfilePatch.mutate({ hairstyle: id });
                          }}
                        >
                          <span className="hair-preview">
                            <HairstyleIcon id={id} />
                          </span>
                          {label}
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
                        onBlur={(e) => updateProfilePatch.mutate({ hairstyleCustom: e.target.value })}
                        className="mt-2 w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-base outline-none focus:border-[var(--link)]"
                      />
                    )}
                    <div hidden={!addingHair && profile.hairstyle !== "photo"}>
                      <HairstyleRefPicker
                        profile={profile}
                        refs={hairstyleRefs}
                        disabled={busy}
                        onChanged={invalidate}
                      />
                    </div>
                  </div>
                  <div className="mt-8 border-t border-[var(--border)] pt-6">
                    <SkeletonControls
                      key={`${profile.skeletonType}-${profile.shoulderWidth}-${profile.neckLength}-${profile.legLength}`}
                      profile={profile}
                      disabled={busy}
                      onPatch={(patch) => updateProfilePatch.mutate(patch)}
                    />
                  </div>
                  {hasSavedAvatar && settingsChanged && savedMissing.length === 0 && !previewVariation && (
                    <div className="rise-in mt-6 rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-4">
                      <p className="flex items-center gap-1.5 font-semibold">
                        <ScanFace size={17} aria-hidden />
                        髪型・体型の変更
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
                        {matchingVariation?.complete
                          ? "作成済みの組み合わせです。すぐに確認できます。"
                          : matchingVariation?.views.front
                            ? "正面は作成済みです。残りの方向だけを生成します。"
                            : "まずは正面を確認。残り11方向はその間に生成します。確定するまで保存中のアバターは変わりません。"}
                      </p>
                      <button
                        type="button"
                        onClick={() => requestVariation.mutate()}
                        disabled={busy || requestVariation.isPending}
                        className="metal-dark mt-3 flex w-full items-center justify-center gap-2 rounded-[var(--radius)] py-3.5 font-semibold disabled:opacity-50"
                      >
                        {variationJob ? (
                          <>
                            <Loader2 size={18} className="animate-spin" aria-hidden />
                            正面を生成中…
                          </>
                        ) : matchingVariation?.complete ? (
                          <>
                            <Check size={18} aria-hidden />
                            プレビューを確認
                          </>
                        ) : (
                          <>
                            <Sparkles size={18} aria-hidden />
                            顔を固定してプレビュー
                          </>
                        )}
                      </button>
                    </div>
                  )}
                  {previewVariation && (
                    <section className="variation editor-section">
                      <h3>変更後のプレビュー</h3>
                      <p className="editor-summary">
                        {hairstyleLabel(previewVariation.hairstyle, previewVariation.hairstyleRefName)} /{" "}
                        {SKELETONS.find((sk) => sk.id === previewVariation.skeletonType)?.label}
                      </p>
                      <button
                        type="button"
                        className="quiet-action phone-only"
                        onClick={() =>
                          document.getElementById("custom-viewer")?.scrollIntoView({ block: "start" })
                        }
                      >
                        全身を確認する
                      </button>

                      <GenerationProgress
                        done={ANGLES.filter(({ angle }) => previewVariation.views[angle]).length}
                        total={12}
                        active={Boolean(variationJob)}
                      />
                      {!previewVariation.complete && !variationJob ? (
                        <button
                          type="button"
                          disabled={busy || savedMissing.length > 0}
                          onClick={() => requestVariation.mutate()}
                          className="metal-dark mt-3 w-full rounded-xl py-3 font-semibold disabled:opacity-50"
                        >
                          残りの方向を再開
                        </button>
                      ) : profile.appliedVariationId === previewVariation.id ? (
                        <p role="status" className="mt-3 text-sm">
                          確定を受け付けました。12方向がそろうと保存版が切り替わります。
                        </p>
                      ) : (
                        <button
                          type="button"
                          onClick={() => confirmVariation.mutate(previewVariation.id)}
                          disabled={
                            confirmVariation.isPending || cancelJob.isPending || (busy && !variationJob)
                          }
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
                        {variationJob ? "変換をキャンセル" : "プレビューを閉じる"}
                      </button>
                    </section>
                  )}
                  {cachedVariations.length > 0 && (
                    <div className="mt-5">
                      <p className="text-sm font-semibold">
                        作成済みの髪型・体型
                        <span className="ml-2 text-xs font-normal text-[var(--dim)]">
                          選ぶと保存版が切り替わります
                        </span>
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {cachedVariations.map((variation) => (
                          <button
                            key={variation.id}
                            type="button"
                            disabled={busy || confirmVariation.isPending}
                            onClick={() => confirmVariation.mutate(variation.id)}
                            className="metal flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold text-[var(--text)] disabled:opacity-50"
                          >
                            <RefreshCw size={14} aria-hidden />
                            {hairstyleLabel(variation.hairstyle, variation.hairstyleRefName)}・
                            {SKELETONS.find((sk) => sk.id === variation.skeletonType)?.label ?? ""}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {!firstSetup && (
                    <details className="editor-section avatar-reset">
                      <summary>アバターを作り直す{hasSavedAvatar ? "・保存を解除" : ""}</summary>
                      <p className="editor-summary">
                        登録写真{profile.photos.length}
                        枚から、顔も含めて12方向を作り直します。生成には数分かかります。
                      </p>
                      <button
                        type="button"
                        className="ts-button secondary"
                        disabled={busy || !hasAvatarBase || !profile.photos.length}
                        onClick={() => requestAvatar.mutate()}
                      >
                        <RefreshCw size={17} aria-hidden />
                        写真から再生成
                      </button>
                      {hasSavedAvatar &&
                        (confirmRemove ? (
                          <div className="confirm-remove">
                            <p>保存を解除すると、次の試着は登録写真を使って生成します。</p>
                            <button
                              type="button"
                              onClick={() =>
                                removeSavedAvatar.mutate(undefined, {
                                  onSuccess: () => setConfirmRemove(false),
                                })
                              }
                              disabled={busy}
                            >
                              保存を解除
                            </button>
                            <button type="button" onClick={() => setConfirmRemove(false)}>
                              やめる
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemove(true)}
                            disabled={busy}
                            className="quiet-action"
                          >
                            <LockOpen size={15} aria-hidden />
                            アバターの保存を解除
                          </button>
                        ))}
                    </details>
                  )}
                </>
              )}
            </section>
          </div>
        ) : !hasAvatarBase || !profile ? (
          <SetupHero onSetup={() => setTab("custom")} />
        ) : (
          <div className="workspace dressing tab-in">
            <section id="outfit" aria-label="着せ替え" className="viewer" tabIndex={-1}>
              <Turntable
                views={stageViews}
                resetVersion={viewerVersion}
                generating={!!pendingJob}
                progress={counts}
                badge={
                  progress ||
                  (history
                    ? "履歴のコーデを表示中"
                    : needsOutfitGenerate && stageMissing.length < 12
                      ? "試着前のアバターを表示中"
                      : outfitPartial
                        ? `残り${stageMissing.length}方向が未生成です`
                        : null)
                }
                emptyText={
                  defaultSelection
                    ? "服を選ぶか、アバター設定から全身を作成してください。"
                    : "試着を始めると、ここに全身が表示されます。"
                }
              >
                {!history && <OutfitRails equipped={equipped} onChoose={setSheet} disabled={busy} />}
              </Turntable>
              <div className="look-actions">
                {feedback}
                {cancel}
                {history && (
                  <div className="mt-4 space-y-2 text-sm">
                    {!historyAvailable && (
                      <p>削除済み、またはカテゴリが変わったアイテムがあるため、再試着できません。</p>
                    )}
                    {historyAvailable && (
                      <button
                        type="button"
                        className="metal-dark w-full rounded-xl py-3"
                        disabled={busy}
                        onClick={() => {
                          const { outerId, topsId, bottomsId, shoesId, bagId, necklaceId, capId, eyewearId } =
                            history;
                          setSelection.mutate(
                            { outerId, topsId, bottomsId, shoesId, bagId, necklaceId, capId, eyewearId },
                            { onSuccess: () => setHistoryId(null) },
                          );
                        }}
                      >
                        この組み合わせを使う
                      </button>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2.5 font-semibold disabled:opacity-50"
                        disabled={busy || requestHistoryRegen.isPending || !historyAvailable}
                        onClick={() => {
                          const { outerId, topsId, bottomsId, shoesId, bagId, necklaceId, capId, eyewearId } =
                            history;
                          requestHistoryRegen.mutate({
                            outerId,
                            topsId,
                            bottomsId,
                            shoesId,
                            bagId,
                            necklaceId,
                            capId,
                            eyewearId,
                          });
                        }}
                      >
                        再生成
                      </button>
                      {confirmDeleteRender === history.id ? (
                        <>
                          <button
                            type="button"
                            className="flex-1 rounded-xl bg-[var(--danger)] py-2.5 font-semibold text-white"
                            onClick={() => deleteRender.mutate(history.id)}
                          >
                            削除する
                          </button>
                          <button
                            type="button"
                            className="flex-1 rounded-xl border border-[var(--border)] py-2.5 font-semibold"
                            onClick={() => setConfirmDeleteRender(null)}
                          >
                            やめる
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2.5 font-semibold text-[var(--danger)]"
                          onClick={() => setConfirmDeleteRender(history.id)}
                        >
                          履歴を削除
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      className="w-full py-2"
                      onClick={() => {
                        setHistoryId(null);
                        setConfirmDeleteRender(null);
                        resetViewer((v) => v + 1);
                      }}
                    >
                      現在のコーデに戻る
                    </button>
                  </div>
                )}
                {!history && !pendingJob && (
                  <>
                    {defaultSelection && !matchedRender ? (
                      <button
                        type="button"
                        className="metal-dark ts-button"
                        onClick={() => setSheet("tops")}
                        disabled={busy}
                      >
                        <Hanger />
                        トップスを選ぶ
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="ts-button metal-dark"
                        disabled={busy || (!hasSavedAvatar && !profile.photos.length)}
                        onClick={() => requestOutfit.mutate(Boolean(matchedRender) && !outfitPartial)}
                      >
                        {requestOutfit.isPending ? (
                          <>
                            <Loader2 size={18} aria-hidden className="animate-spin" />
                            試着を準備中…
                          </>
                        ) : needsOutfitGenerate ? (
                          <>
                            <Hanger />
                            このコーデで試着する
                          </>
                        ) : outfitPartial ? (
                          <>
                            <RotateCw size={17} aria-hidden />
                            残り{stageMissing.length}方向を生成
                          </>
                        ) : (
                          <>
                            <RefreshCw size={16} aria-hidden />
                            このコーデを再生成
                          </>
                        )}
                      </button>
                    )}
                    {hasSavedAvatar ? (
                      <p className="studio-note">
                        <Lock size={13} aria-hidden />
                        {defaultSelection
                          ? "選んでいない服には黒T・黒デニム・黒シューズを使用"
                          : savedMissing.length > 0
                            ? "先にアバターの残りの向きを生成します"
                            : "顔と体型を固定して12方向で試着。生成には数分かかります。"}
                      </p>
                    ) : (
                      <button
                        type="button"
                        className="quiet-action"
                        onClick={() => (profile.photos.length ? setTab("custom") : openProfile())}
                      >
                        <SlidersHorizontal size={16} aria-hidden />
                        {profile.photos.length ? "アバターを保存して顔と体型を固定" : "試着用の写真を登録"}
                      </button>
                    )}
                    {hasSavedAvatar && savedMissing.length > 0 && (
                      <button
                        className="quiet-action"
                        type="button"
                        disabled={busy}
                        onClick={() => requestSavedFill.mutate()}
                      >
                        <RotateCw size={16} aria-hidden />
                        アバターの残り{savedMissing.length}方向を生成
                      </button>
                    )}
                  </>
                )}
              </div>
            </section>

            <section className="library" aria-label="アイテムとコーデ">
              <div className="library-head">
                <div className="library-tabs" role="group" aria-label="ワードローブとコーデ履歴の切り替え">
                  {(
                    [
                      ["wardrobe", "ワードローブ", items.length],
                      ["history", "コーデ履歴", renders.length],
                    ] as const
                  ).map(([id, label, count]) => (
                    <button
                      type="button"
                      key={id}
                      aria-pressed={dressSubTab === id}
                      onClick={() => {
                        setDressSubTab(id);
                        setConfirmDeleteRender(null);
                        if (id === "wardrobe") setHistoryId(null);
                      }}
                    >
                      {label}
                      <span>{count}</span>
                    </button>
                  ))}
                </div>
                {dressSubTab === "wardrobe" && (
                  <AddItemButton
                    label="服を追加"
                    onCreated={(item) => {
                      invalidate();
                      setDetailId(item.id);
                    }}
                  />
                )}
              </div>

              {dressSubTab === "history" ? (
                <section aria-label="コーデ履歴" className="history">
                  {renders.length === 0 ? (
                    <div className="library-empty">
                      <RotateCcw size={30} aria-hidden />
                      <h2>試着したコーデがここに残ります</h2>
                      <p>服を選んで試着すると、過去のコーデも回転して見返せます。</p>
                      <button
                        type="button"
                        className="quiet-action"
                        onClick={() => setDressSubTab("wardrobe")}
                      >
                        ワードローブに戻る
                      </button>
                    </div>
                  ) : (
                    <ul className="wardrobe-grid">
                      {renders.map((render) => {
                        const thumb = render.views.front ?? Object.values(render.views).find(Boolean);
                        const active = render.id === (history ?? matchedRender)?.id;
                        const itemNames = SLOTS.map(
                          ({ key }) => items.find((i) => i.id === render[key])?.name,
                        )
                          .filter(Boolean)
                          .join(" / ");
                        return (
                          <li key={render.id} className="rise-in relative">
                            <button
                              type="button"
                              className="history-look"
                              aria-pressed={active}

                              onClick={() => {
                                setHistoryId(render.id);
                                setConfirmDeleteRender(null);
                                resetViewer((v) => v + 1);
                                goToLook();
                              }}
                            >
                              <span>
                                {thumb ? <img src={thumb} alt="" loading="lazy" /> : "生成待ち"}
                                {active && <Check size={16} aria-hidden />}
                              </span>
                              <strong>{new Date(render.createdAt).toLocaleDateString("ja-JP")}</strong>
                              <small>{hairstyleLabel(render.hairstyle, render.hairstyleRefName)}</small>
                              {itemNames && <small>{itemNames}</small>}
                              <span className="sr-only">コーデを表示</span>
                            </button>
                            {confirmDeleteRender === render.id ? (
                              <span className="history-confirm">
                                <button
                                  type="button"
                                  onClick={() => deleteRender.mutate(render.id)}
                                  disabled={deleteRender.isPending}
                                >
                                  削除
                                </button>
                                <button type="button" onClick={() => setConfirmDeleteRender(null)}>
                                  やめる
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="history-delete"
                                aria-label="このコーデを削除"
                                disabled={deleteRender.isPending}
                                onClick={() => setConfirmDeleteRender(render.id)}
                              >
                                <Trash2 size={16} aria-hidden />
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              ) : (
                <section aria-label="ワードローブ">
                  {items.length === 0 ? (
                    <div className="library-empty">
                      <Hanger size={38} />
                      <h2>最初の服を追加しよう</h2>
                      <p>
                        気になる服のスクリーンショットから、ブランド・サイズ・価格を読み取り、寸法が写っていない場合は検索します。
                      </p>
                    </div>
                  ) : (
                    <>
                      <CategoryBar value={wardrobeTab} onChange={setWardrobeTab} />
                      {visibleItems.length ? (
                        <WardrobeGrid
                          items={visibleItems}
                          selection={selection}
                          onOpen={setDetailId}
                          onEquip={equip}
                          disabled={busy}
                        />
                      ) : (
                        <div className="library-empty">
                          <Shirt size={30} aria-hidden />
                          <h2>このカテゴリはまだ空です</h2>
                          <button
                            type="button"
                            className="quiet-action"
                            onClick={() => setWardrobeTab("all")}
                          >
                            すべての服を見る
                          </button>
                        </div>
                      )}
                      {needsOutfitGenerate && !pendingJob && (
                        <button className="phone-only see-look" type="button" onClick={goToLook}>
                          <ArrowUp size={16} aria-hidden />
                          選んだコーデを確認
                        </button>
                      )}
                    </>
                  )}
                </section>
              )}
            </section>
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
                  ? `「${item.name}」を選択しました。寸法も取得済みです。`
                  : `「${item.name}」を選択しました。寸法は詳細画面で再検索できます。`,
              );
            }}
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
              setNotice(`「${detailItem.name}」を選択しました。`);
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

// The glass controls take an explicit theme; the app itself follows
// prefers-color-scheme, so mirror that here.
function useDarkMode(): boolean {
  const [dark, setDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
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
  const debounced = (label: string, set: (v: number) => void, commit: (v: number) => void) => (v: number) => {
    set(v);
    const prev = commitTimers.current.get(label);
    if (prev) clearTimeout(prev);
    commitTimers.current.set(
      label,
      setTimeout(() => commit(v), 700),
    );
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
      label: "肩幅",
      low: "狭い",
      high: "広い",
      value: shoulder,
      set: setShoulder,
      commit: (v) => {
        if (v !== profile.shoulderWidth) onPatch({ shoulderWidth: v });
      },
    },
    {
      label: "首の長さ",
      low: "短い",
      high: "長い",
      value: neck,
      set: setNeck,
      commit: (v) => {
        if (v !== profile.neckLength) onPatch({ neckLength: v });
      },
    },
    {
      label: "脚の長さ",
      low: "短い",
      high: "長い",
      value: legs,
      set: setLegs,
      commit: (v) => {
        if (v !== profile.legLength) onPatch({ legLength: v });
      },
    },
  ];
  return (
    <div>
      <p className="text-base font-semibold">
        骨格
        <span className="ml-2 text-xs font-normal text-[var(--dim)]">スライダーで体型を微調整</span>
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
            className={`relative flex h-10 items-center justify-center rounded-full text-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-[var(--link)] disabled:opacity-50 ${
              profile.skeletonType === id
                ? "font-semibold text-neutral-900 dark:text-white [[data-glass-traveling]_&]:text-neutral-500 dark:[[data-glass-traveling]_&]:text-neutral-400"
                : "font-medium text-[var(--dim)] hover:text-[var(--text)]"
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
      <div className="skeleton-sliders mt-4 space-y-5">
        {sliders.map(({ label, low, high, value, set, commit }) => (
          <div key={label} inert={disabled || undefined} className={disabled ? "opacity-50" : undefined}>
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

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      className="room-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-up">
        <div className="sheet-heading">
          <h2 title={title}>{title}</h2>
          <button type="button" onClick={onClose} aria-label="閉じる">
            <X size={19} aria-hidden />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </dialog>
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
  big,
}: {
  label: string;
  categoryHint?: Slot;
  onCreated: (item: Item) => void;
  big?: boolean;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [localError, setLocalError] = useState("");
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const create = useMutation({
    mutationFn: async (file: File) => api.createItem({ image: await prepareImage(file), categoryHint }),
    onSuccess: (data) => {
      setPreview(null);
      setLocalError("");
      onCreated(data.item);
    },
    onError: (e) => {
      setPreview(null);
      // Keep one announcement next to the picker, including inside a dialog.
      setLocalError(errText(e));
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
    <span className={big ? "block w-full" : "contents"}>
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
              <img
                src={preview}
                alt="選んだアイテムのスクリーンショット"
                className="max-h-64 w-full object-contain"
              />
              <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55 px-4 text-center font-semibold text-white">
                <Loader2 size={26} className="animate-spin" aria-hidden />
                商品情報を読み取っています…
              </span>
            </>
          ) : (
            <span className="flex flex-col items-center gap-2 px-6 py-10">
              <ImagePlus size={32} aria-hidden />
              <span className="font-semibold">{label}</span>
              <span className="text-sm leading-relaxed text-[var(--dim)]">
                商品のスクリーンショットからブランド・サイズ・価格を読み取ります。
              </span>
            </span>
          )
        ) : create.isPending ? (
          <>
            <Loader2 size={16} className="animate-spin" aria-hidden />
            解析中…
          </>
        ) : (
          <>
            <Plus size={16} aria-hidden />
            {label}
          </>
        )}
      </label>
      {localError && (
        <span role="alert" className="mt-2 block w-full text-sm font-semibold text-[var(--danger)]">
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
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const selected =
    profile.hairstyle === "photo" ? (refs.find((r) => r.id === profile.hairstyleRefId) ?? null) : null;
  const missingSelected = profile.hairstyle === "photo" && profile.hairstyleRefId !== null && !selected;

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
    mutationFn: (id: number) => api.updateProfile({ hairstyle: "photo", hairstyleRefId: id }),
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
      <p className="text-sm font-semibold">
        参考写真から髪型を選ぶ
        <span className="block mt-1 text-xs font-normal text-[var(--dim)]">
          顔は変えず、参考写真から髪型だけを反映します。
        </span>
      </p>
      {missingSelected && (
        <p role="alert" className="mt-2 text-sm font-semibold text-[var(--danger)]">
          参考写真が削除されました。別の写真を選んでください。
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
      <ul className="photo-grid mt-3 grid grid-cols-4 gap-2">
        {refs.map((ref) => {
          const isSelected = selected?.id === ref.id;
          const isSaved = profile.savedHairstyle === "photo" && profile.savedHairstyleRefId === ref.id;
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
                      {isSelected && isSaved ? "適用中" : isSelected ? "選択中" : "保存アバター"}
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
                  className="photo-delete"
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
            <span className="px-1 text-center text-[11px] font-semibold leading-tight">写真を追加</span>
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
          <label htmlFor="hairstyle-ref-name" className="mb-1.5 block text-sm font-semibold">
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
            髪の長さ・分け目・束感・毛流れ・色味を反映します。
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
}: {
  slot: Slot;
  items: Item[];
  equippedId: number | null;
  onEquip: (id: number | null) => void;
  onOpenItem: (id: number) => void;
  onCreated: (item: Item) => void;
}) {
  const meta = SLOTS.find((s) => s.slot === slot);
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
          <span className="block font-semibold">{isAccessorySlot(slot) ? "なし" : meta?.defaultLabel}</span>
          <span className="block text-sm text-[var(--dim)]">
            {isAccessorySlot(slot) ? "小物を外して試着" : "このカテゴリの選択を解除"}
          </span>
        </span>
        {equippedId === null && <Check size={20} aria-hidden />}
      </button>

      {items.length > 0 && (
        <ul className="wardrobe-grid slot-options">
          {items.map((item) => (
            <Garment
              key={item.id}
              item={item}
              picker
              selected={item.id === equippedId}
              onOpen={() => onOpenItem(item.id)}
              onChoose={() => onEquip(item.id)}
            />
          ))}
        </ul>
      )}
      <div className="mt-5">
        <AddItemButton
          big
          label={`${meta?.label ?? "アイテム"}の画像を追加`}
          categoryHint={slot}
          onCreated={onCreated}
        />
      </div>
    </div>
  );
}

function ProfileForm({
  generating,
  profile,
  onChanged,
  onGenerated,
}: {
  generating: boolean;
  profile: Profile | null;
  onChanged: () => Promise<void>;
  onGenerated: () => void;
}) {
  const [height, setHeight] = useState(profile?.heightCm?.toString() ?? "");
  const [weight, setWeight] = useState(profile?.weightKg?.toString() ?? "");
  const [desc, setDesc] = useState(profile?.appearanceDesc ?? "");
  const [previews, setPreviews] = useState<string[]>([]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);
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
      setNotice(`写真${data.profile.photos.length}枚から特徴を更新しました。内容をご確認ください。`);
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
      setNotice("プロフィールを保存しました。");
      return onChanged();
    },
    onError: (e) => setError(errText(e)),
  });

  const generate = useMutation({
    mutationFn: async () => {
      await saveProfile();
      return api.requestAvatarGeneration({});
    },
    onSuccess: async () => {
      setError("");
      setNotice("");
      await onChanged();
      onGenerated();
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
      setError(`写真は最大8枚です。あと${8 - photos.length}枚まで選べます。`);
      return;
    }
    setPreviews(files.map((f) => URL.createObjectURL(f)));
    setNotice("");
    setError("");
    uploadPhotos.mutate(files);
  };

  const busy =
    generating || uploadPhotos.isPending || deletePhoto.isPending || save.isPending || generate.isPending;

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="font-semibold">自分の写真　{photos.length} / 8 枚</p>
        <p className="text-xs text-[var(--dim)]">複数選択可</p>
      </div>
      <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
        正面・斜め・横顔など、角度や表情が違う写真を選ぶと、より本人に近づきます。
      </p>
      <div
        className="photo-grid mt-3 grid grid-cols-4 gap-2"
        data-empty={(!photos.length && !previews.length) || undefined}
      >
        {photos.map((photo, i) => (
          <div key={photo.id} className="relative">
            <img
              src={photo.url}
              alt={`登録した自分の写真${i + 1}`}
              className="aspect-square w-full rounded-[var(--radius)] object-cover object-top"
            />
            <button
              type="button"
              aria-label={`写真${i + 1}を削除`}
              onClick={() => deletePhoto.mutate(photo.id)}
              disabled={busy}
              className="photo-delete"
            >
              <X size={13} aria-hidden />
            </button>
          </div>
        ))}
        {previews.map((src, i) => (
          <div key={`preview-${i}`} className="relative">
            <img
              src={src}
              alt="解析中の写真"
              className="aspect-square w-full rounded-[var(--radius)] object-cover opacity-60"
            />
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
            <span className="text-[13px] font-semibold">{photos.length ? "追加" : "写真を選ぶ"}</span>
          </label>
        )}
      </div>
      {uploadPhotos.isPending && (
        <p className="pulse-soft mt-2 text-sm font-semibold text-[var(--dim)]">
          写真から顔や髪の特徴を読み取っています…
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
      <p className="mt-1.5 text-xs text-[var(--dim)]">体型や着丈を再現するために使います。</p>

      <div className="mt-5">
        <FieldLabel htmlFor="appearance">顔や髪の特徴</FieldLabel>
        <textarea
          id="appearance"
          {...FIELDS.updateProfile.appearanceDesc}
          rows={3}
          placeholder="写真を登録すると自動で入力されます"
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          className={`${inputClass} leading-relaxed`}
        />
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]">必要に応じて英語で補足できます。</p>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm font-semibold text-[var(--danger)]">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => generate.mutate()}
        disabled={busy || !desc.trim() || photos.length === 0}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-[var(--radius)] metal-dark py-4 font-semibold text-[var(--on-accent)] disabled:opacity-40"
      >
        {generate.isPending ? (
          <>
            <Loader2 size={18} className="animate-spin" aria-hidden />
            生成を開始中…
          </>
        ) : (
          <>
            <Sparkles size={18} aria-hidden />
            保存してアバターを生成
          </>
        )}
      </button>
      <button type="button" onClick={() => save.mutate()} disabled={busy} className="quiet-action">
        プロフィールだけ保存
      </button>
    </div>
  );
}

const INFO_STATUS_LABEL: Record<Item["infoStatus"], string> = {
  unknown: "サイズ表を検索するか、寸法を直接入力してください。",
  from_screenshot: "画像から読み取った寸法です。",
  found: "検索で取得した寸法です。",
  not_found: "寸法が見つかりません。検索ワードを変えるか、直接入力してください。",
  manual: "手入力した寸法です。",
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
  const meta = SLOTS.find((s) => s.slot === item.category);
  const isEquipped = !!meta && selection[meta.key] === item.id;
  const [savedNotice, setSavedNotice] = useState("");
  const [panel, setPanel] = useState<"size" | "item">("size");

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

  const tryOnPending = jobs.some((j) => j.kind === "tryon" && j.itemId === item.id && j.status === "pending");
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
    update.mutate(
      {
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
      },
      {
        onSuccess: ({ item: saved }) => {
          setSavedNotice("変更を保存しました。");
          setDimensions(saved.dimensionsText);
          setDimensionSourceUrl(saved.dimensionSourceUrl);
          setSearchQuery(saved.searchQuery);
        },
      },
    );

  return (
    <div className="item-detail" onChange={() => setSavedNotice("")}>
      <div className="detail-photo">
        <img src={item.sourceUrl} alt="元の商品スクリーンショット" />
      </div>
      <div className="detail-facts">
        <div>
          <strong>{item.brand || CATEGORY_LABEL[item.category]}</strong>
          <span>
            {[item.brand && CATEGORY_LABEL[item.category], item.sizeLabel && "サイズ " + item.sizeLabel]
              .filter(Boolean)
              .join(" / ")}
          </span>
        </div>
        {item.priceYen != null && <strong>{yen(item.priceYen)}</strong>}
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

      <div className="detail-actions">
        <button
          type="button"
          className="secondary"
          onClick={() => tryOn.mutate()}
          disabled={tryOn.isPending || jobs.some((j) => j.status === "pending" || j.status === "queued")}
        >
          {tryOn.isPending || tryOnPending ? (
            <>
              <Loader2 size={16} className="animate-spin" aria-hidden />
              試着中…
            </>
          ) : (
            <>
              <Hanger size={18} />
              {item.resultUrl ? "単品を再生成" : "単品で試着"}
            </>
          )}
        </button>
        {meta && (
          <button
            type="button"
            onClick={() => onEquip(meta.slot)}
            disabled={
              isEquipped ||
              category !== item.category ||
              tryOn.isPending ||
              jobs.some((j) => j.status === "pending" || j.status === "queued")
            }
            className="metal-dark"
          >
            {isEquipped ? (
              <>
                <Check size={16} aria-hidden />
                選択中
              </>
            ) : (
              <>
                <Plus size={16} aria-hidden />
                コーデに追加
              </>
            )}
          </button>
        )}
      </div>
      {category !== item.category && (
        <p className="editor-summary">カテゴリの変更を保存してから、コーデに追加してください。</p>
      )}
      {tryOnPending && (
        <p className="editor-summary" role="status">
          登録写真を使って試着中です。数分かかります。
        </p>
      )}
      <div className="detail-tabs" role="group" aria-label="アイテムの編集">
        <button type="button" aria-pressed={panel === "size"} onClick={() => setPanel("size")}>
          <Ruler size={16} aria-hidden />
          寸法・検索
        </button>
        <button type="button" aria-pressed={panel === "item"} onClick={() => setPanel("item")}>
          <SlidersHorizontal size={16} aria-hidden />
          商品情報
        </button>
      </div>
      <div hidden={panel !== "size"}>
        <p className="mt-1 text-sm text-[var(--dim)]">{INFO_STATUS_LABEL[item.infoStatus]}</p>
        <div className="mt-3">
          <FieldLabel htmlFor="detail-dimensions">試着に使う寸法メモ</FieldLabel>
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
          disabled={search.isPending || update.isPending}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] py-3 font-semibold disabled:opacity-50"
        >
          {search.isPending ? (
            <>
              <Loader2 size={17} className="animate-spin" aria-hidden />
              寸法を検索中…
            </>
          ) : (
            <>
              <Search size={17} aria-hidden />
              検索して寸法を取得
            </>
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

      <div hidden={panel !== "item"}>
        <div className="mt-5 flex items-center gap-2">
          <div className="grid flex-1 grid-cols-3 gap-2" role="group" aria-label="ステータス">
            {(Object.keys(STATUS_LABEL) as Status[]).map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={item.status === status}
                onClick={() => update.mutate({ id: item.id, status })}
                className={`rounded-[var(--radius)] py-2.5 text-sm font-semibold ${
                  item.status === status ? "metal-dark" : "border border-[var(--border)] text-[var(--dim)]"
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
          <input
            id="detail-name"
            {...FIELDS.updateItem.name}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor="detail-brand">ブランド</FieldLabel>
            <input
              id="detail-brand"
              {...FIELDS.updateItem.brand}
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <FieldLabel htmlFor="detail-category">カテゴリ</FieldLabel>
            <select
              id="detail-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as Item["category"])}
              className={inputClass}
            >
              {(Object.keys(CATEGORY_LABEL) as Item["category"][]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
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
            year: "numeric",
            month: "long",
            day: "numeric",
          })}
          に追加
        </p>
      </div>
      {savedNotice && (
        <p className="studio-note" role="status">
          {savedNotice}
        </p>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm font-semibold text-[var(--danger)]">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={saveFields}
        disabled={update.isPending || search.isPending}
        className="mt-5 w-full rounded-[var(--radius)] metal-dark py-4 font-semibold text-[var(--on-accent)] disabled:opacity-40"
      >
        変更を保存
      </button>

      {confirmDelete ? (
        <div className="mt-4 rounded-[var(--radius)] border border-[var(--border)] px-4 py-4 text-center">
          <p className="font-semibold">このアイテムを削除しますか？</p>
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
