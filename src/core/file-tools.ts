export const FILE_TOOLS = [
  { id: "redact", label: "截圖個資遮蔽", short: "遮蔽", description: "框選要遮住的區域，匯出已覆蓋的 PNG。" },
  { id: "heic", label: "HEIC 批次轉 JPG", short: "HEIC", description: "在裝置上將 HEIC／HEIF 主圖逐張轉成 JPG，再打包下載。" },
  { id: "stitch", label: "截圖長圖拼接", short: "長圖", description: "依順序拼接截圖，偵測相鄰圖片重疊的部分。" },
] as const;

export type FileToolId = (typeof FILE_TOOLS)[number]["id"];

export interface MaskRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type FileToolTask =
  | { kind: "redact"; file: File; rectangles: MaskRect[] }
  | { kind: "heic"; file: File; quality: number }
  | { kind: "stitch"; files: File[]; overrides: (number | null)[] };

export const SCREENSHOT_ACCEPT = "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp";
export const HEIC_ACCEPT = "image/heic,image/heif,.heic,.heif";
export const MAX_MASKS = 100;

export function isHeicFile(file: Pick<File, "name" | "type">): boolean {
  return /\.(heic|heif)$/iu.test(file.name) || /^image\/(heic|heif)(-sequence)?$/u.test(file.type);
}
