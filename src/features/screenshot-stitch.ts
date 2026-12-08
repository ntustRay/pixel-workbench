import { context, surface } from "./canvas";
import { alignScreenshots, findScreenshotOverlap, overlapLimit, type ScreenshotSample } from "./screenshot-overlap";

export const MAX_STITCH_HEIGHT = 16_384;
export const MAX_STITCH_PIXELS = 24_000_000;

function sample(image: ImageBitmap, height: number): ScreenshotSample {
  const canvas = surface(40, height);
  const ctx = context(canvas);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height, rgba: ctx.getImageData(0, 0, canvas.width, height).data };
}

/** Builds one vertical PNG without adding duplicated rows above a confirmed seam. */
export function stitchScreenshots(bitmaps: ImageBitmap[], overrides: (number | null)[]) {
  const { width, heights } = alignScreenshots(bitmaps);
  if (heights.some(height => height > MAX_STITCH_HEIGHT)) throw new Error("單張截圖太長，請先裁短後再拼接。");
  const overlaps: number[] = [];
  const unresolved: number[] = [];
  let previous: ScreenshotSample | undefined;
  for (let index = 0; index < bitmaps.length; index++) {
    const needsPrevious = index > 0 && overrides[index - 1] == null;
    const needsNext = index + 1 < bitmaps.length && overrides[index] == null;
    const current = needsPrevious || needsNext ? sample(bitmaps[index], heights[index]) : undefined;
    if (index > 0) {
      const manual = overrides[index - 1];
      if (manual != null) {
        const max = overlapLimit(heights[index - 1], heights[index]);
        if (!Number.isInteger(manual) || manual < 0 || manual > max) {
          throw new Error(`第 ${index + 1} 張的重疊值請輸入 0 至 ${max} px。`);
        }
        overlaps.push(manual);
      } else {
        const overlap = previous && current ? findScreenshotOverlap(previous, current) : null;
        if (overlap === null) unresolved.push(index + 1);
        overlaps.push(overlap ?? 0);
      }
    }
    previous = current;
  }

  const height = heights.reduce((total, rows, index) => total + rows - (overlaps[index - 1] ?? 0), 0);
  if (height > MAX_STITCH_HEIGHT || width * height > MAX_STITCH_PIXELS) {
    throw new Error("長圖超過 16,384 px 或 2,400 萬像素，請減少截圖數量。");
  }
  const canvas = surface(width, height);
  const ctx = context(canvas);
  ctx.imageSmoothingQuality = "high";
  let top = 0;
  for (let index = 0; index < bitmaps.length; index++) {
    const bitmap = bitmaps[index];
    const rows = heights[index];
    const overlap = overlaps[index - 1] ?? 0;
    const visible = rows - overlap;
    const skip = overlap * bitmap.height / rows;
    ctx.drawImage(bitmap, 0, skip, bitmap.width, bitmap.height - skip, 0, top, width, visible);
    top += visible;
  }
  return { canvas, overlaps, unresolved };
}
