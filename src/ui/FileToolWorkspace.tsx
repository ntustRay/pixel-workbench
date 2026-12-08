import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Download, Trash2, Upload } from "lucide-react";
import { ImageProcessor } from "../core/client";
import { downloadBlob, formatBytes, MAX_FILE_BYTES, MAX_FILES, outputName, validateFile, zipImages } from "../core/files";
import { HEIC_ACCEPT, isHeicFile, SCREENSHOT_ACCEPT, type FileToolId, type MaskRect } from "../core/file-tools";
import { DEFAULT_SETTINGS, type PipelineResult } from "../core/types";
import { RedactionEditor } from "./RedactionEditor";
import { useObjectUrl } from "./useObjectUrl";

type SelectedFile = { id: string; file: File };
type Completed = { blob: Blob; name: string; image?: PipelineResult };

const instructions = {
  redact: "加入一張 JPG、PNG 或 WebP 截圖。",
  heic: "加入最多 20 張 HEIC／HEIF，每張最多 30 MB。每個檔案只取主圖。",
  stitch: "加入 2 至 20 張截圖，由上到下排列。輸出寬度以最窄截圖為準，最多 2,400 px。",
};

function PreviewThumbnail({ file }: { file: File }) {
  const url = useObjectUrl(file);
  return url ? <img className="stitch-thumbnail" src={url} alt="" /> : null;
}

export function FileToolWorkspace({ tool }: { tool: FileToolId }) {
  const [items, setItems] = useState<SelectedFile[]>([]);
  const [rectangles, setRectangles] = useState<MaskRect[]>([]);
  const [overrides, setOverrides] = useState<(number | null)[]>([]);
  const [detected, setDetected] = useState<number[]>([]);
  const [quality, setQuality] = useState(90);
  const [completed, setCompleted] = useState<Completed>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const job = useRef<AbortController | undefined>(undefined);
  const processor = useRef(new ImageProcessor());
  const input = useRef<HTMLInputElement>(null);
  const resultUrl = useObjectUrl(completed?.image?.blob);
  const isHeic = tool === "heic";
  const isRedaction = tool === "redact";
  const limit = isRedaction ? 1 : MAX_FILES;

  useEffect(() => () => {
    job.current?.abort();
    processor.current.dispose();
  }, []);

  function add(files: readonly File[]) {
    if (job.current || !files.length) return;
    const accepted: SelectedFile[] = [];
    const errors: string[] = [];
    const capacity = isRedaction ? 1 : limit - items.length;
    if (files.length > capacity) errors.push(`最多放入 ${limit} 張，已略過超出上限的檔案。`);
    for (const file of files.slice(0, Math.max(0, capacity))) {
      try {
        if (isHeic) {
          if (!isHeicFile(file) || file.size === 0 || file.size > MAX_FILE_BYTES) throw new Error(`${file.name}：請選擇 30 MB 以下的 HEIC／HEIF。`);
        } else validateFile(file);
        accepted.push({ id: crypto.randomUUID(), file });
      } catch (cause) {
        errors.push(cause instanceof Error ? cause.message : "無法加入圖片。");
      }
    }
    if (accepted.length) {
      setItems(current => isRedaction ? accepted : [...current, ...accepted]);
      setRectangles([]);
      setCompleted(undefined);
      setStatus("");
    }
    setError(errors.join("\n"));
  }

  function changeOrder(next: SelectedFile[]) {
    setItems(next);
    setCompleted(undefined);
    setOverrides([]);
    setDetected([]);
    setStatus("");
    setError("");
  }

  function move(index: number, step: number) {
    const next = [...items];
    const target = index + step;
    [next[index], next[target]] = [next[target], next[index]];
    changeOrder(next);
  }

  function cancel() {
    job.current?.abort();
    job.current = undefined;
    processor.current.dispose();
    setBusy(false);
    setStatus("已取消處理。");
  }

  async function process() {
    if (job.current || !items.length || (isRedaction && !rectangles.length) || (tool === "stitch" && items.length < 2)) return;
    const controller = new AbortController();
    job.current = controller;
    setBusy(true);
    setCompleted(undefined);
    setError("");
    setStatus("正在處理圖片…");
    try {
      let output: Completed;
      if (isHeic) {
        const blob = await zipImages(items, async ({ file }, index) => {
          setStatus(`轉檔 ${index + 1} / ${items.length} · ${file.name}`);
          try {
            const result = await processor.current.processFileTool({ kind: "heic", file, quality: quality / 100 });
            return { blob: result.blob, name: outputName(file.name, { ...DEFAULT_SETTINGS, tool: "export", format: "image/jpeg" }, index) };
          } catch (cause) {
            throw new Error(`${file.name}：${cause instanceof Error ? cause.message : "轉檔失敗。"}`);
          }
        }, controller.signal);
        output = { blob, name: "pixel-workbench-heic-jpg.zip" };
      } else {
        const image = await processor.current.processFileTool(isRedaction
          ? { kind: "redact", file: items[0].file, rectangles }
          : { kind: "stitch", files: items.map(item => item.file), overrides });
        controller.signal.throwIfAborted();
        setDetected(image.overlaps ?? []);
        output = { blob: image.blob, name: isRedaction ? "redacted.png" : "stitched-screenshots.png", image };
      }
      controller.signal.throwIfAborted();
      setCompleted(output);
      setStatus(output.image
        ? `處理完成 · ${output.image.width} × ${output.image.height} px · ${formatBytes(output.blob.size)}`
        : `已轉換 ${items.length} 張 JPG · ${formatBytes(output.blob.size)}`);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : "圖片處理失敗。");
        setStatus("處理未完成，可調整檔案後重試。");
      }
    } finally {
      if (job.current === controller) {
        job.current = undefined;
        if (isHeic) processor.current.dispose();
        setBusy(false);
      }
    }
  }

  return <section className="file-tool-workspace" aria-label="檔案處理工作區"
    onDragOver={event => event.preventDefault()}
    onDrop={event => { event.preventDefault(); add(Array.from(event.dataTransfer.files)); }}
    onPaste={event => {
      const files = Array.from(event.clipboardData.files);
      if (files.length) { event.preventDefault(); add(files); }
    }}>
    <div className="file-tool-picker">
      <input ref={input} className="visually-hidden" type="file" aria-label="選擇處理檔案"
        accept={isHeic ? HEIC_ACCEPT : SCREENSHOT_ACCEPT} multiple={!isRedaction} disabled={busy}
        onChange={event => {
          add(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = "";
        }} />
      <button className="mc-button secondary-button" type="button" onClick={() => input.current?.click()} disabled={busy}>
        <Upload size={16} /> {isRedaction && items.length ? "更換截圖" : "加入檔案"}
      </button>
      <p>{instructions[tool]} 也可拖放到工作區。</p>
    </div>
    {items.length > 0 && !isRedaction && <ol className="file-tool-list" aria-label={isHeic ? "待轉檔清單" : "拼接順序"}>
      {items.map(({ id, file }, index) => <li key={id}>
        <div className="file-tool-row">
          {!isHeic && <PreviewThumbnail file={file} />}
          <span title={file.name}>{file.name}</span>
          {!isHeic && <>
            <button className="mc-button icon-button" type="button" aria-label={`上移 ${file.name}`}
              disabled={busy || index === 0} onClick={() => move(index, -1)}><ArrowUp size={16} /></button>
            <button className="mc-button icon-button" type="button" aria-label={`下移 ${file.name}`}
              disabled={busy || index === items.length - 1} onClick={() => move(index, 1)}><ArrowDown size={16} /></button>
          </>}
          <button className="mc-button icon-button" type="button" aria-label={`移除 ${file.name}`} disabled={busy}
            onClick={() => changeOrder(items.filter(item => item.id !== id))}><Trash2 size={16} /></button>
        </div>
        {!isHeic && index > 0 && <label className="overlap-field">
          第 {index + 1} 張上方重疊（px）
          <input className="mc-field" type="number" min="0" step="1" max="16384" disabled={busy}
            placeholder={detected[index - 1] === undefined ? "自動" : `自動：${detected[index - 1]}`}
            value={overrides[index - 1] ?? ""}
            onChange={event => {
              const value = event.currentTarget.valueAsNumber;
              setOverrides(current => {
                const next = [...current];
                next[index - 1] = Number.isFinite(value) ? value : null;
                return next;
              });
              setCompleted(undefined);
              setStatus("");
            }} />
        </label>}
      </li>)}
    </ol>}
    {isRedaction && items.length > 0 && <RedactionEditor key={items[0].id} file={items[0].file}
      rectangles={rectangles} disabled={busy} onChange={next => { setRectangles(next); setCompleted(undefined); setStatus(""); }} />}
    {isHeic && <label className="quality-field">JPG 品質
      <input type="range" min="40" max="100" value={quality} disabled={busy}
        onChange={event => { setQuality(event.currentTarget.valueAsNumber); setCompleted(undefined); setStatus(""); }} />
      <output>{quality}%</output>
    </label>}
    <div className="file-tool-actions">
      <button type="button" className="mc-button primary-button"
        disabled={busy || !items.length || (isRedaction && !rectangles.length) || (tool === "stitch" && items.length < 2)}
        onClick={() => void process()}>{isRedaction ? "套用遮蔽" : isHeic ? "轉成 JPG" : "拼接截圖"}</button>
      {busy && <button type="button" className="mc-button secondary-button" onClick={cancel}>取消處理</button>}
      <button type="button" className="mc-button secondary-button" disabled={!completed || busy}
        onClick={() => { if (completed) downloadBlob(completed.blob, completed.name); }}>
        <Download size={16} /> {isHeic ? "下載 JPG ZIP" : "下載 PNG"}
      </button>
    </div>
    {isHeic && <a className="file-tool-hint file-tool-license" href={`${import.meta.env.BASE_URL}wasm/heif/LICENSE`} target="_blank" rel="noreferrer">HEIC 解碼器授權</a>}
    <p className="file-tool-hint" role="status">{status}</p>
    {error && <p className="error-banner file-tool-error" role="alert">{error}</p>}
    {completed?.image?.warnings.map(warning => <p key={warning} className="warning-banner" role="note">{warning}</p>)}
    {resultUrl && <div className="file-tool-result"><img src={resultUrl} alt={isRedaction ? "遮蔽結果" : "拼接結果"} /></div>}
  </section>;
}
