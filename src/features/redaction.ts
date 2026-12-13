import { MAX_MASKS, type MaskRect } from "../core/file-tools";
import { context, copyImage } from "./canvas";

// Coordinates are fractions of the oriented source. Round outward before covering pixels.
export function maskBounds(rectangle: MaskRect, width: number, height: number) {
  const values = [rectangle.x, rectangle.y, rectangle.width, rectangle.height];
  if (!values.every(Number.isFinite) || rectangle.width <= 0 || rectangle.height <= 0) {
    throw new Error("遮蔽區域的座標或尺寸無效。");
  }
  const left = Math.max(0, Math.floor(rectangle.x * width));
  const top = Math.max(0, Math.floor(rectangle.y * height));
  const right = Math.min(width, Math.ceil((rectangle.x + rectangle.width) * width));
  const bottom = Math.min(height, Math.ceil((rectangle.y + rectangle.height) * height));
  if (right <= left || bottom <= top) throw new Error("遮蔽區域必須與圖片重疊。");
  return { left, top, width: right - left, height: bottom - top };
}

export function redactImage(image: ImageBitmap, rectangles: MaskRect[]): OffscreenCanvas {
  if (!rectangles.length || rectangles.length > MAX_MASKS) {
    throw new Error(`請設定 1 至 ${MAX_MASKS} 個遮蔽區域。`);
  }
  const bounds = rectangles.map(rectangle => maskBounds(rectangle, image.width, image.height));
  const canvas = copyImage(image);
  const ctx = context(canvas);
  ctx.fillStyle = "#000000";
  for (const rectangle of bounds) {
    ctx.fillRect(rectangle.left, rectangle.top, rectangle.width, rectangle.height);
  }
  return canvas;
}
