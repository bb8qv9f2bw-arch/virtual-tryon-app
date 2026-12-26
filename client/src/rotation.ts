// Available frames are sorted by their physical angle in [0, 360).
// Interpolate only across consecutive 30° frames. During generation,
// or on older four-view outfits, report the photograph actually on screen.
export function rotationAt<T extends { deg: number }>(frames: readonly T[], angle: number) {
  if (!frames.length) return null;
  const position = ((angle % 360) + 360) % 360;
  const nextIndex = frames.findIndex((frame) => frame.deg > position);
  const end = nextIndex === -1 ? 0 : nextIndex;
  const start = (end + frames.length - 1) % frames.length;
  const before = frames[start]!;
  const after = frames[end]!;
  const gap = (after.deg - before.deg + 360) % 360;
  const offset = (position - before.deg + 360) % 360;
  const nearest = offset > gap / 2 ? after : before;
  return {
    nearest,
    primary: gap === 30 ? before : nearest,
    secondary: after,
    opacity: gap === 30 ? offset / gap : 0,
  };
}
