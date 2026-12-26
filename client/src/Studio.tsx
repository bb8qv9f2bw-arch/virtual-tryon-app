import { rotationAt } from "./rotation";
import { useEffect, useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent } from "react";
import { RotateCcw, RotateCw, ScanFace, ZoomIn, ZoomOut } from "lucide-react";
import type { api, ApiResponse } from "./api";
import { exteriorMask, subjectBounds } from "./frame";

export type Angle =
  | "front"
  | "deg30"
  | "deg60"
  | "right"
  | "deg120"
  | "deg150"
  | "back"
  | "deg210"
  | "deg240"
  | "left"
  | "deg300"
  | "deg330";
export type Views = NonNullable<ApiResponse<typeof api, "getState">["profile"]>["avatarViews"];
// 12-direction turntable at 30-degree steps.
export const ANGLES: { angle: Angle; label: string; deg: number }[] = [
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
export const EMPTY_VIEWS: Views = {
  front: null,
  deg30: null,
  deg60: null,
  right: null,
  deg120: null,
  deg150: null,
  back: null,
  deg210: null,
  deg240: null,
  left: null,
  deg300: null,
  deg330: null,
};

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

export function GenerationProgress({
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
    <div
      className="generation-progress"
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="生成の進捗"
    >
      <div className="progress-track">
        <div
          className={active ? "progress-metal" : ""}
          style={{ transform: `scaleX(${Math.min(1, pct / 100)})` }}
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
// onto one fixed 3:4 studio canvas: background sampled from the corners,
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
      const corners = [corner(2, 2), corner(aw - 3, 2), corner(2, ah - 3), corner(aw - 3, ah - 3)];
      const avg = [0, 1, 2].map((c) =>
        Math.round(corners.reduce((sum, px) => sum + (px[c] ?? 0), 0) / corners.length),
      );
      topColor = [0, 1, 2].map((c) => Math.round(((corners[0]?.[c] ?? 237) + (corners[1]?.[c] ?? 237)) / 2));
      bottomColor = [0, 1, 2].map((c) =>
        Math.round(((corners[2]?.[c] ?? 237) + (corners[3]?.[c] ?? 237)) / 2),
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
  // The mask floods in from the canvas edges. Padding a darker source
  // with the target white first would isolate its entire background.
  if (topColor && bottomColor) {
    const padding = ctx2d.createLinearGradient(0, 0, 0, H);
    padding.addColorStop(0, "rgb(" + topColor.join(",") + ")");
    padding.addColorStop(1, "rgb(" + bottomColor.join(",") + ")");
    ctx2d.fillStyle = padding;
  } else {
    ctx2d.fillStyle = bg;
  }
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
            prev[angle]?.url === url && prev[angle]?.result === result
              ? prev
              : { ...prev, [angle]: { url, result } },
          );
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [views]);
  const out = { ...views };
  for (const { angle } of ANGLES) {
    const frame = normalized[angle];
    if (frame && frame.url === views[angle]) out[angle] = frame.result;
  }
  return out;
}

// The ring sits just under the shoes, around the axis of rotation.
// The gap at the back keeps the rim off the legs.
function StudioRing() {
  return (
    <svg className="orbit" viewBox="0 0 380 46" aria-hidden>
      <path className="glint" d="M116 5C-58 12-31 42 190 42S438 12 264 5" />
      <path className="rim" d="M116 4C-58 11-31 41 190 41S438 11 264 4" />
      <path className="orbit-marker" d="M190 44l-5-6h10Z" />
    </svg>
  );
}

// Keep the gesture surface separate from clothing, angle and zoom controls.
// In particular buttons must not be descendants of the image role.
export function Turntable({
  views: rawViews,
  resetVersion = 0,
  badge,
  emptyText,
  generating,
  progress,
  children,
}: {
  views: Views;
  resetVersion?: number;
  badge?: string | null;
  children?: ReactNode;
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
    setPan({ x: 0, y: 0 });
  }, [resetVersion]);
  const identityRef = useRef<string | null>(null);
  const lastSrcRef = useRef<string | null>(null);
  const wasGeneratingRef = useRef(false);
  const exitTimerRef = useRef(0);
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const normalized = ((angle % 360) + 360) % 360;
  const available = ANGLES.filter(({ angle: a }) => views[a]);
  const pose = rotationAt(available, normalized);
  const nearest = pose?.nearest ?? ANGLES[0];
  const primarySrc = pose ? views[pose.primary.angle] : null;
  const identity = rawViews.front ?? ANGLES.map(({ angle: a }) => rawViews[a]).find(Boolean) ?? null;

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

  // Always take the shortest arc, including after multiple whole turns.
  const animateAngleTo = (target: number, duration = 360) => {
    cancelAnimationFrame(angleAnimRef.current);
    cancelAnimationFrame(momentumRef.current);
    const start = angleRef.current;
    const delta = ((target - (start % 360) + 540) % 360) - 180;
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

  const snapToFrame = () => {
    // A flick can run for many frames after pointerup. Read the live
    // angle, since the event's captured pose predates the inertia.
    const settled = rotationAt(available, angleRef.current);
    if (settled && available.length > 1) animateAngleTo(settled.nearest.deg, 220);
  };
  const stepFrame = (direction: 1 | -1) => {
    const i = available.indexOf(nearest);
    const next = available[(i + direction + available.length) % available.length];
    if (next) animateAngleTo(next.deg, 240);
  };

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
    if (gesture.mode === "rotate" && available.length > 1) {
      const now = performance.now();
      const dt = Math.max(1, now - gesture.lastT);
      // Smoothed, capped release velocity so flicks feel weighted rather
      // than jittery (instant samples spike on the last pointer event).
      const instant = ((e.clientX - gesture.lastX) * 0.6) / dt;
      gesture.velocity = Math.max(-1, Math.min(1, gesture.velocity * 0.65 + instant * 0.35));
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
        wasRotateDrag && gesture && performance.now() - gesture.lastT <= 90 ? gesture.velocity : 0;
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
      if (wasTap && available.length) {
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

  const canTurn = available.length > 1;
  const zoomed = zoom > 1;
  const rotation = Math.round(normalized) % 360;
  return (
    <div className="studio" data-zoomed={zoomed || undefined}>
      <div className="studio-stage">
        <div
          ref={stageRef}
          role={available.length ? "img" : undefined}
          aria-label={
            available.length
              ? `全身写真、${nearest.label}、${nearest.deg}度。左右にドラッグして回転、ピンチでズーム`
              : undefined
          }
          className="studio-scene"
          style={{ touchAction: zoomed ? "none" : "pan-y" }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
        >
          {available.length === 0 ? (
            <div className="scene-empty">
              <ScanFace size={32} aria-hidden />
              <p>{emptyText ?? "アバターを生成すると、ここに全身が表示されます。"}</p>
            </div>
          ) : (
            <div
              className="studio-model"
              style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
            >
              <div key={enterKey} className="stage-enter absolute inset-0">
                <img src={primarySrc ?? undefined} alt="" draggable={false} />
                {pose && pose.opacity > 0 && (
                  <img
                    src={views[pose.secondary.angle] ?? undefined}
                    alt=""
                    draggable={false}
                    style={{ opacity: pose.opacity }}
                  />
                )}
              </div>
              {exitSrc && <img src={exitSrc} alt="" draggable={false} className="stage-exit" />}
            </div>
          )}
        </div>
        {canTurn && !zoomed && <StudioRing />}
        {available.length > 0 && (
          <>
            <div aria-hidden className="studio-angle">
              <span>{nearest.deg}°</span>
              {nearest.label}
            </div>
            <button
              type="button"
              className="studio-zoom"
              onClick={() => (zoomed ? resetZoom() : applyZoom(2))}
              aria-label={zoomed ? "ズームをリセット" : "全身写真を拡大"}
            >
              {zoomed ? (
                <>
                  <span>{Math.round(zoom * 100)}%</span>
                  <ZoomOut aria-hidden size={19} />
                </>
              ) : (
                <ZoomIn aria-hidden size={20} />
              )}
            </button>
          </>
        )}
        {!zoomed && children}
      </div>
      {canTurn && (
        <div className="studio-controls">
          <div className="angle-controls">
            <button
              type="button"
              aria-label={available.length === 12 ? "左に30度回転" : "左の画像に回転"}
              onClick={() => stepFrame(-1)}
            >
              <RotateCcw size={18} aria-hidden />
            </button>
            <div className="angle-ruler">
              <div aria-hidden="true" className="ruler-steps">
                {Array.from({ length: 61 }, (_, i) => (
                  <i key={i} />
                ))}
              </div>
              <input
                type="range"
                min={0}
                max={359}
                value={rotation}
                aria-label="回転角度"
                aria-valuetext={`${nearest.deg}度、${nearest.label}`}
                onPointerDown={() => {
                  cancelAnimationFrame(angleAnimRef.current);
                  cancelAnimationFrame(momentumRef.current);
                }}
                onChange={(e) => onAngle(Number(e.target.value))}
                onPointerUp={snapToFrame}
                onKeyDown={(e) => {
                  if (["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"].includes(e.key)) {
                    e.preventDefault();
                    stepFrame(e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 1);
                  }
                }}
              />
            </div>
            <button
              type="button"
              aria-label={available.length === 12 ? "右に30度回転" : "右の画像に回転"}
              onClick={() => stepFrame(1)}
            >
              <RotateCw size={18} aria-hidden />
            </button>
          </div>
          <div className="angle-presets" role="group" aria-label="向き">
            {CARDINAL_ANGLES.map(({ angle: a, label, deg }) => (
              <button
                key={a}
                type="button"
                disabled={!views[a]}
                aria-pressed={nearest.angle === a}
                onClick={() => animateAngleTo(deg)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {(badge || (progress && progress.total > 1)) && (
        <div className="studio-feedback" role="status">
          {badge && <p>{badge}</p>}
          {progress && progress.total > 1 && <GenerationProgress {...progress} active />}
        </div>
      )}
    </div>
  );
}
