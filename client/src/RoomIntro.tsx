import { Camera, SlidersHorizontal, User, Check } from "lucide-react";
import type { api, ApiResponse } from "./api";
import { EMPTY_VIEWS, Turntable } from "./Studio";
import photos from "./studio-sample.json";

// Four small local WebPs, packaged as data URLs for Muse's single client
// bundle. The demonstration is read-only and stays outside the user's state.
const sampleViews = { ...EMPTY_VIEWS, ...photos };
export function SampleStage() {
  return (
    <div className="sample">
      <Turntable views={sampleViews} />
      <span className="sample-caption">着用サンプル</span>
    </div>
  );
}

export function Hanger({ size = 21 }: { size?: number }) {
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
      <path d="M9.5 6.8a2.5 2.5 0 1 1 4.1 1.9L12 10v1m0 0-9.3 6.1A1 1 0 0 0 3.3 19h17.4a1 1 0 0 0 .6-1.9L12 11Z" />
    </svg>
  );
}

type Tab = "dress" | "custom";

export function RoomHeader({
  tab,
  profile,
  onChange,
  onProfile,
}: {
  tab: Tab;
  profile: ApiResponse<typeof api, "getState">["profile"];
  onChange: (tab: Tab) => void;
  onProfile: () => void;
}) {
  const photo = profile?.savedAvatarViews.front ?? profile?.avatarViews.front;
  return (
    <header className="room-header">
      <div className="room-mast">
        <h1 className="wordmark">
          <svg viewBox="0 0 48 38" fill="none" stroke="currentColor" strokeWidth="3.3" aria-hidden>
            <ellipse cx="18" cy="19" rx="9.8" ry="18.7" transform="rotate(39 18 19)" />
            <ellipse cx="30" cy="19" rx="9.8" ry="18.7" transform="rotate(39 30 19)" />
          </svg>
          TRY-ON ROOM
        </h1>
        <div className="room-nav" role="group" aria-label="画面切り替え">
          <button type="button" aria-pressed={tab === "dress"} onClick={() => onChange("dress")}>
            <Hanger />
            着せ替え
          </button>
          <button type="button" aria-pressed={tab === "custom"} onClick={() => onChange("custom")}>
            <SlidersHorizontal size={17} aria-hidden />
            アバター<span>設定</span>
          </button>
        </div>
        {profile && (
          <button className="identity" type="button" onClick={onProfile}>
            <span>
              {[profile.heightCm && profile.heightCm + " cm", profile.weightKg && profile.weightKg + " kg"]
                .filter(Boolean)
                .join(" / ") || "プロフィール"}
            </span>
            <span className="sr-only">プロフィールを編集</span>
            <span className="portrait">
              {photo ? <img src={photo} alt="" /> : <User size={18} aria-hidden />}
            </span>
          </button>
        )}
      </div>
    </header>
  );
}

export function SetupHero({ onSetup }: { onSetup: () => void }) {
  return (
    <div className="workspace welcome tab-in">
      <SampleStage />
      <section className="welcome-copy">
        <h2>
          気になる服を、
          <br />
          自分のアバターで。
        </h2>
        <p>
          写真と身長・体重から、全身アバターを作成します。服のスクリーンショットを追加すると、着こなしを12方向から確認できます。
        </p>
        <button type="button" className="ts-button metal-dark" onClick={onSetup}>
          <Camera size={19} aria-hidden />
          写真を登録する
        </button>
        <p className="welcome-note">
          <Check size={15} aria-hidden />
          登録できる写真は8枚まで。アバターの生成に使います。
        </p>
      </section>
    </div>
  );
}
