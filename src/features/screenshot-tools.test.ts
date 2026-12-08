import { describe, expect, it } from "vitest";
import { maskBounds } from "./redaction";
import { alignScreenshots, findScreenshotOverlap, overlapLimit } from "./screenshot-overlap";

function sample(start: number, height: number, texture = true) {
  const width = 40;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      rgba[offset] = texture ? ((start + y + 1) * 109 + x * x * 179) % 253 : 121;
      rgba[offset + 1] = texture ? ((start + y + 23) * 38 + x * 74) % 251 : 121;
      rgba[offset + 2] = texture ? ((start + y + 37) * 113 + x * 51) % 241 : 121;
      rgba[offset + 3] = 255;
    }
  }
  return { width, height, rgba };
}

describe("redaction geometry", () => {
  it("rounds outward to fully cover pixels and clamps to source bounds", () => {
    expect(maskBounds({ x: 0.11, y: 0.22, width: 1, height: 0.31 }, 10, 10))
      .toEqual({ left: 1, top: 2, width: 9, height: 4 });
  });

  it("rejects invalid and off-image rectangles", () => {
    expect(() => maskBounds({ x: Number.NaN, y: 0, width: 1, height: 1 }, 10, 10)).toThrow();
    expect(() => maskBounds({ x: 2, y: 0, width: .1, height: 1 }, 10, 10)).toThrow();
  });
});

describe("screenshot overlap", () => {
  it("finds the exact shared rows in textured screenshots", () => {
    expect(findScreenshotOverlap(sample(0, 240), sample(183, 210))).toBe(57);
  });

  it("returns no match for blank or unrelated screenshots", () => {
    expect(findScreenshotOverlap(sample(0, 240, false), sample(183, 210, false))).toBeNull();
    expect(findScreenshotOverlap(sample(0, 240), sample(250, 210))).toBeNull();
  });

  it("keeps output width within limits and scales the heights proportionally", () => {
    expect(alignScreenshots([{ width: 320, height: 640 }, { width: 640, height: 960 }]))
      .toEqual({ width: 320, heights: [640, 480] });
    expect(overlapLimit(200, 120)).toBe(108);
  });
});
