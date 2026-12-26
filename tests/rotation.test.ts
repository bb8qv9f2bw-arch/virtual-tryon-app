import { expect, test } from "bun:test";
import { rotationAt } from "../client/src/rotation";

const twelve = Array.from({ length: 12 }, (_, index) => ({ deg: index * 30 }));

test("rotation crosses zero in either direction and after multiple spins", () => {
  for (const angle of [-725, -5, 355, 1075]) {
    const pose = rotationAt(twelve, angle)!;
    expect(pose.primary.deg).toBe(330);
    expect(pose.secondary.deg).toBe(0);
    expect(pose.nearest.deg).toBe(0);
    expect(pose.opacity).toBeCloseTo(25 / 30);
  }
  for (const frame of twelve) {
    expect(rotationAt(twelve, frame.deg)?.primary).toBe(frame);
    expect(rotationAt(twelve, frame.deg)?.opacity).toBe(0);
  }
});

test("sparse and legacy outfits show a real view instead of a double exposure", () => {
  const legacy = twelve.filter((f) => f.deg % 90 === 0);
  expect(rotationAt(legacy, 50)?.nearest.deg).toBe(90);
  expect(rotationAt(legacy, 50)?.opacity).toBe(0);
  const partial = [{ deg: 60 }, { deg: 90 }, { deg: 180 }];
  expect(rotationAt(partial, 0)?.primary.deg).toBe(60);
  expect(rotationAt(partial, 72)?.opacity).toBeCloseTo(0.4);
  expect(rotationAt(partial, 145)?.primary.deg).toBe(180);
  expect(rotationAt([{ deg: 90 }], 300)?.opacity).toBe(0);
  expect(rotationAt([], 120)).toBeNull();
});
