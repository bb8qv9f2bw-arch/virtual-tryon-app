import { Camera, Pencil, ScanFace } from "lucide-react";
import type { api } from "./api";

export type HairstyleId = NonNullable<Parameters<typeof api.updateProfile>[0]["hairstyle"]>;

// A common face outline keeps each cut easy to compare, even at phone size.
const styles = {
  "center-part": "M6 21Q2 13 7 8Q11 2 18 5Q23 2 29 8Q34 14 30 21L28 17Q21 16 18 9Q15 16 8 17Z",
  mash: "M5 21Q1 5 17 4Q34 4 31 21L27 18Q17 20 10 18L9 16L8 19Z",
  short:
    "M6 21L5 12L7 13L6 8L10 9L13 4L15 6L22 3L21 5L27 5L26 7L31 10L29 11L31 16L29 21L27 15L24 14L22 16L18 13L16 15L12 13L9 16Z",
  "up-bang": "M6 21Q4 15 7 10L5 6Q12 9 15 3L16 5Q26 0 30 7L27 8Q33 12 30 21L27 16Q22 15 18 10Q14 15 10 13Z",
  "two-block": "M6 21L6 14L5 14Q3 5 17 5Q29 0 31 10L29 11L30 21L27 16L27 12Q19 17 10 15L9 14Z",
  wolf: "M5 30Q8 23 5 16L3 16Q6 4 16 4L15 2Q28 3 31 13L33 15L30 15Q28 24 32 29L27 26L26 29L23 27L27 20L26 14L24 17L19 12L15 17L15 14L10 18L9 16L9 22L13 27L10 30L9 26Z",
  perm: "M6 21Q1 20 4 15Q0 10 6 9Q6 3 12 5Q15 0 20 4Q26 1 28 7Q34 7 31 13Q35 19 29 21L27 16Q23 19 21 14Q18 20 14 15Q12 19 9 16Z",
  long: "M3 29Q6 24 5 17Q4 3 18 4Q31 3 31 17Q30 27 34 29L25 31L22 28L27 22L26 16Q20 15 17 9Q15 14 10 14L9 22L14 28L11 31Z",
  buzz: "M7 20Q4 5 18 5Q32 5 29 20L26 14Q17 12 10 14Z",
};

export function HairstyleIcon({ id }: { id: HairstyleId }) {
  if (id === "keep") return <ScanFace size={23} aria-hidden />;
  if (id === "custom") return <Pencil size={21} aria-hidden />;
  if (id === "photo") return <Camera size={22} aria-hidden />;
  return (
    <svg aria-hidden viewBox="0 0 36 36" width={32} height={32} fill="currentColor">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        d="M8 14Q7 24 12 28Q18 34 24 28Q29 24 28 14"
      />
      <path d={styles[id]} />
    </svg>
  );
}
