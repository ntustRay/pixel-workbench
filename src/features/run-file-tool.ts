import { MAX_FILES, validateFile } from "../core/files";
import type { FileToolTask } from "../core/file-tools";
import type { PipelineResult } from "../core/types";
import { heicToJpeg } from "./heic";
import { redactImage } from "./redaction";
import { stitchScreenshots } from "./screenshot-stitch";

async function readScreenshot(file: File) {
  validateFile(file);
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error(`${file.name}：無法讀取截圖。`);
  }
  if (image.width * image.height > 24_000_000 || Math.max(image.width, image.height) > 16_384) {
    image.close();
    throw new Error(`${file.name}：截圖上限為 2,400 萬像素或單邊 16,384 px。`);
  }
  return image;
}

async function pngResult(canvas: OffscreenCanvas): Promise<PipelineResult> {
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return { blob, width: canvas.width, height: canvas.height, warnings: [], faces: 0 };
}

export async function runFileTool(task: FileToolTask, assetBase: string): Promise<PipelineResult> {
  if (task.kind === "heic") return heicToJpeg(task.file, task.quality, assetBase);
  if (task.kind === "redact") {
    const bitmap = await readScreenshot(task.file);
    try {
      return await pngResult(redactImage(bitmap, task.rectangles));
    } finally {
      bitmap.close();
    }
  }

  if (task.files.length < 2 || task.files.length > MAX_FILES) throw new Error("請加入 2 至 20 張截圖。");
  const bitmaps: ImageBitmap[] = [];
  try {
    let pixels = 0;
    for (const file of task.files) {
      const bitmap = await readScreenshot(file);
      bitmaps.push(bitmap);
      pixels += bitmap.width * bitmap.height;
      if (pixels > 48_000_000) throw new Error("所有來源截圖合計超過 4,800 萬像素，請分批拼接。");
    }
    const { canvas, overlaps, unresolved } = stitchScreenshots(bitmaps, task.overrides);
    const result = await pngResult(canvas);
    if (unresolved.length) result.warnings.push(`第 ${unresolved.join("、")} 張的接縫未辨識，暫以 0 px 拼接。可手動調整重疊。`);
    return { ...result, overlaps };
  } finally {
    for (const bitmap of bitmaps) bitmap.close();
  }
}
