import { useState, useLayoutEffect, useRef } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Glasses,
  Info,
  Plus,
  Ruler,
  Shirt,
  ShoppingBag,
  Star,
} from "lucide-react";
import type { api, ApiResponse } from "./api";

type State = ApiResponse<typeof api, "getState">;
type Item = State["items"][number];
type Selection = State["selection"];
export type Slot = "outer" | "tops" | "bottoms" | "shoes" | "bag" | "necklace" | "cap" | "eyewear";
export const CATEGORY_LABEL: Record<Item["category"], string> = {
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
export const SLOTS: {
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

export function isAccessorySlot(slot: Slot): boolean {
  return SLOTS.find((s) => s.slot === slot)?.group === "accessory";
}
export function yen(price: number | null): string | null {
  return price == null ? null : `¥${price.toLocaleString("ja-JP")}`;
}

// Silhouettes distinguish outerwear from shirts and trousers at a glance.
const outline = {
  outer: "M8 3 4 5 1.5 16 5 17 7 10 6 21h12l-1-11 2 7 3.5-1L20 5l-4-2z M8 3l4 5 4-5 M12 8v13",
  bottoms: "M6 3h12l2 18h-6l-2-11-2 11H4L6 3zm0 3h12",
  cap: "M3 16v-3a8 8 0 0 1 16 0v1l3 3q-3 1-8-1-5-2-11 0zm0 0q9-5 16-2M10 5q5 2 4 8",
  shoes: "M3 8c4 2 6 1 7-2 2 3 5 5 10 6q2 0 2 4v2H2V9l1-1zm-1 7h20m-10-6-1.5 2M15 10.5 13.5 13",
  necklace: "M3 4c0 6 4 12 9 12s9-6 9-12 M12 16l3 3-3 3-3-3z",
};
export function SlotIcon({ slot, size = 21 }: { slot: Slot; size?: number }) {
  if (slot === "tops") return <Shirt size={size} aria-hidden />;
  if (slot === "bag") return <ShoppingBag size={size} aria-hidden />;
  if (slot === "eyewear") return <Glasses size={size} aria-hidden />;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={outline[slot]} />
    </svg>
  );
}

export function OutfitRails({
  equipped,
  onChoose,
  disabled,
}: {
  equipped: (slot: Slot) => Item | null;
  onChoose: (slot: Slot) => void;
  disabled: boolean;
}) {
  return (
    <>
      {(["clothes", "accessory"] as const).map((group) => (
        <div
          className={`outfit-rail rail-${group}`}
          key={group}
          role="group"
          aria-label={group === "clothes" ? "着せ替えスロット" : "小物スロット"}
        >
          {SLOTS.filter((s) => s.group === group).map(({ slot, label, defaultLabel }) => {
            const item = equipped(slot);
            const name = item?.name || defaultLabel;
            return (
              <button
                key={slot}
                type="button"
                onClick={() => onChoose(slot)}
                disabled={disabled}
                aria-label={`${label}を選ぶ（現在：${name}）`}
                title={label + " / " + name}
              >
                <span className="slot-thumb">
                  {item ? <img src={item.sourceUrl} alt="" /> : <SlotIcon slot={slot} size={23} />}
                </span>
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      ))}
    </>
  );
}

export type Filter = "all" | Slot | "other";
const filters: { slot: Filter; label: string }[] = [
  { slot: "all", label: "すべて" },
  ...SLOTS,
  { slot: "other", label: "その他" },
];

export function CategoryBar({ value, onChange }: { value: Filter; onChange: (next: Filter) => void }) {
  const rail = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(3);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canAdvance, setCanAdvance] = useState(true);
  const showArrows = columns < filters.length;

  useLayoutEffect(() => {
    const el = rail.current;
    const bar = el?.parentElement;
    if (!el || !bar) return;
    const update = () => {
      setCanGoBack(el.scrollLeft > 1);
      setCanAdvance(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
    };
    // Fit whole labels, with two separate 44px controls when the list overflows.
    // Measure the outer bar so the controls cannot trigger a resize loop.
    const resize = () => {
      const w = bar.clientWidth;
      const minTab = parseFloat(getComputedStyle(el).fontSize) * 6;
      setColumns(w >= filters.length * minTab ? filters.length : Math.max(2, Math.floor((w - 88) / minTab)));
      update();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(bar);
    observer.observe(el);
    el.addEventListener("scroll", update);
    resize();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, []);

  useLayoutEffect(() => {
    const el = rail.current;
    if (!el) return;
    const i = filters.findIndex((filter) => filter.slot === value);
    const step = el.clientWidth / columns;
    // Keep the filter visible when it changes outside the strip (e.g. reset).
    el.scrollLeft = Math.max((i - columns + 1) * step, Math.min(i * step, el.scrollLeft));
  }, [value, columns]);

  const scroll = (sign: 1 | -1) => {
    const el = rail.current;
    el?.scrollBy({
      left: sign * el.clientWidth,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  };
  return (
    <div className="category-bar">
      <div className="category-rail" role="group" aria-label="カテゴリ絞り込み" ref={rail}>
        {filters.map((f) => (
          <button
            key={f.slot}
            type="button"
            style={{ flexBasis: 100 / columns + "%" }}
            aria-pressed={f.slot === value}
            onClick={() => onChange(f.slot)}
          >
            {f.label}
          </button>
        ))}
      </div>
      {showArrows && (
        <>
          <button
            type="button"
            className="scroll-filter back"
            aria-label="前のカテゴリを表示"
            disabled={!canGoBack}
            onClick={() => scroll(-1)}
          >
            <ChevronLeft aria-hidden size={17} />
          </button>
          <button
            type="button"
            className="scroll-filter next"
            aria-label="次のカテゴリを表示"
            disabled={!canAdvance}
            onClick={() => scroll(1)}
          >
            <ChevronRight aria-hidden size={17} />
          </button>
        </>
      )}
    </div>
  );
}

export function WardrobeGrid({
  items,
  selection,
  onOpen,
  onEquip,
  disabled,
}: {
  items: Item[];
  selection: Selection;
  onOpen: (id: number) => void;
  onEquip: (slot: Slot, id: number | null) => void;
  disabled: boolean;
}) {
  return (
    <ul className="wardrobe-grid">
      {items.map((item) => {
        const meta = SLOTS.find((s) => s.slot === item.category);
        return (
          <Garment
            key={item.id}
            item={item}
            disabled={disabled}
            selected={!!meta && selection[meta.key] === item.id}
            onOpen={() => onOpen(item.id)}
            onChoose={
              meta ? () => onEquip(meta.slot, selection[meta.key] === item.id ? null : item.id) : undefined
            }
          />
        );
      })}
    </ul>
  );
}

export function Garment({
  item,
  selected,
  disabled,
  picker,
  onOpen,
  onChoose,
}: {
  item: Item;
  selected: boolean;
  disabled?: boolean;
  picker?: boolean;
  onOpen: () => void;
  onChoose?: () => void;
}) {
  const name = item.name || "名前未設定";
  return (
    <li className="garment" data-equipped={selected || undefined}>
      <button
        type="button"
        className="garment-info"
        onClick={picker ? onChoose : onOpen}
        aria-pressed={picker ? selected : undefined}
        title={name}
      >
        <span className="garment-photo">
          <img src={item.sourceUrl} loading="lazy" alt="" />
          {picker && selected ? (
            <span className="picked-check">
              <Check size={15} aria-hidden />
            </span>
          ) : (
            item.favorite && <Star className="garment-favorite" size={15} fill="currentColor" aria-hidden />
          )}
        </span>
        <span className="garment-title">
          <span>{name}</span>
          {item.dimensionsText && <Ruler size={14} aria-hidden />}
        </span>
        <span className="garment-meta">
          <span>
            {[item.brand, item.sizeLabel].filter(Boolean).join(" / ") || CATEGORY_LABEL[item.category]}
          </span>
          {item.priceYen != null && <span>{yen(item.priceYen)}</span>}
        </span>
        <span className="sr-only">
          {item.favorite && "お気に入り。"}
          {item.dimensionsText && "寸法あり。"}
          {picker ? "コーデに追加" : "詳細を開く"}
        </span>
      </button>
      {picker ? (
        <button type="button" className="garment-select" onClick={onOpen} aria-label={`${name}の詳細を開く`}>
          <span>
            <Info size={16} aria-hidden />
          </span>
        </button>
      ) : (
        onChoose && (
          <button
            type="button"
            className="garment-select"
            disabled={disabled}
            aria-pressed={selected}
            aria-label={`${name}を${selected ? "選択から外す" : "コーデに追加"}`}
            onClick={onChoose}
          >
            <span>
              {selected ? <Check aria-hidden size={15} strokeWidth={2.6} /> : <Plus aria-hidden size={16} />}
            </span>
          </button>
        )
      )}
    </li>
  );
}
