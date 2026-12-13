import { MAX_FILE_BYTES } from "../core/files";
import { isHeicFile } from "../core/file-tools";
import { context, surface } from "./canvas";

interface HeifImage {
  get_width(): number;
  get_height(): number;
  is_primary(): boolean;
  display(pixels: ImageData, callback: (data: ImageData | null) => void): void;
  free(): void;
}

interface DecoderModule {
  HeifDecoder: new () => { decode(bytes: Uint8Array): HeifImage[] };
}

let decoder: InstanceType<DecoderModule["HeifDecoder"]> | undefined;

async function getDecoder(assetBase: string) {
  if (decoder) return decoder;
  const url = new URL("wasm/heif/libheif-bundle.mjs", assetBase);
  const module: { default: () => Promise<DecoderModule> } = await import(/* @vite-ignore */ url.href);
  const libheif = await module.default();
  decoder = new libheif.HeifDecoder();
  return decoder;
}

/** Decodes the container's primary still image, then re-encodes pixels without original metadata. */
export async function heicToJpeg(file: File, quality: number, assetBase: string) {
  if (!isHeicFile(file) || file.size === 0 || file.size > MAX_FILE_BYTES) {
    throw new Error("請使用 30 MB 以下的 HEIC 或 HEIF 圖片。");
  }

  const reader = await getDecoder(assetBase);
  const images = reader.decode(new Uint8Array(await file.arrayBuffer()));
  try {
    const image = images.find(item => item.is_primary()) ?? images[0];
    if (!image) throw new Error("無法讀取 HEIC 圖片。");
    const width = image.get_width();
    const height = image.get_height();
    if (width < 1 || height < 1 || width > 8192 || height > 8192 || width * height > 50_000_000) {
      throw new Error("HEIC 圖片上限為 5,000 萬像素，任一邊不得超過 8,192 px。");
    }
    const canvas = surface(width, height);
    const ctx = context(canvas);
    const pixels = await new Promise<ImageData>((resolve, reject) => {
      image.display(ctx.createImageData(width, height), result => {
        if (result) resolve(result);
        else reject(new Error("無法解碼 HEIC 圖片。"));
      });
    });
    // JPEG has no alpha channel. Composite transparent pixels over white.
    for (let i = 0; i < pixels.data.length; i += 4) {
      const alpha = pixels.data[i + 3];
      if (alpha === 255) continue;
      for (let channel = 0; channel < 3; channel++) {
        pixels.data[i + channel] = (pixels.data[i + channel] * alpha + 255 * (255 - alpha)) / 255;
      }
      pixels.data[i + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    const compression = Number.isFinite(quality) ? Math.max(0.4, Math.min(1, quality)) : 0.9;
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: compression });
    if (blob.type !== "image/jpeg") throw new Error("目前瀏覽器無法輸出 JPG。");
    return { blob, width, height, warnings: [], faces: 0 };
  } finally {
    for (const image of images) image.free();
  }
}
