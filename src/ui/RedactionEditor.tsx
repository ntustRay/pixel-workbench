import { useRef, useState, type PointerEvent } from "react";
import { MAX_MASKS, type MaskRect } from "../core/file-tools";
import { useObjectUrl } from "./useObjectUrl";

type Point = { x: number; y: number };
const coordinateFields = [
  ["x", "左側"],
  ["y", "上方"],
  ["width", "寬度"],
  ["height", "高度"],
] as const;

function point(event: PointerEvent<HTMLDivElement>): Point {
  const box = event.currentTarget.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)),
    y: Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)),
  };
}

function rect(from: Point, to: Point): MaskRect {
  return { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), width: Math.abs(from.x - to.x), height: Math.abs(from.y - to.y) };
}

export function RedactionEditor({ file, rectangles, onChange, disabled }: {
  file: File;
  rectangles: MaskRect[];
  onChange: (rectangles: MaskRect[]) => void;
  disabled: boolean;
}) {
  const url = useObjectUrl(file);
  const drag = useRef<{ start: Point; pointerId: number } | undefined>(undefined);
  const [pending, setPending] = useState<MaskRect>();
  const [coordinates, setCoordinates] = useState({ x: 10, y: 10, width: 20, height: 10 });
  const [message, setMessage] = useState("");
  const [loaded, setLoaded] = useState(false);
  const canAdd = !disabled && loaded && rectangles.length < MAX_MASKS;

  function addCoordinates() {
    const { x, y, width, height } = coordinates;
    if (![x, y, width, height].every(Number.isFinite) || x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > 100 || y + height > 100) {
      setMessage("區域座標和尺寸須落在圖片的 0 至 100% 內。");
      return;
    }
    setMessage("");
    onChange([...rectangles, { x: x / 100, y: y / 100, width: width / 100, height: height / 100 }]);
  }

  return <>
    <p className="file-tool-hint">在預覽上拖曳框選，或輸入區域座標。匯出後請檢查所有要遮住的內容。</p>
    {url && <div className="redaction-stage">
      <div className="redaction-image"
        onPointerDown={event => {
          if (!canAdd || drag.current || event.button !== 0) return;
          const start = point(event);
          drag.current = { start, pointerId: event.pointerId };
          setPending(rect(start, start));
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          if (drag.current?.pointerId === event.pointerId) setPending(rect(drag.current.start, point(event)));
        }}
        onPointerUp={event => {
          if (drag.current?.pointerId !== event.pointerId) return;
          const selection = rect(drag.current.start, point(event));
          drag.current = undefined;
          setPending(undefined);
          if (selection.width > 0 && selection.height > 0) onChange([...rectangles, selection]);
        }}
        onPointerCancel={() => { drag.current = undefined; setPending(undefined); }}>
        <img src={url} alt="遮蔽區域預覽" draggable={false}
          onLoad={() => setLoaded(true)} onError={() => setMessage("無法預覽截圖，請更換檔案。")} />
        {[...rectangles, ...(pending ? [pending] : [])].map((item, index) => (
          <span key={index} aria-hidden="true" className="redaction-box" style={{
            left: `${item.x * 100}%`, top: `${item.y * 100}%`,
            width: `${item.width * 100}%`, height: `${item.height * 100}%`,
          }} />
        ))}
      </div>
    </div>}
    <div className="file-tool-actions">
      <span role="status">已標記 {rectangles.length} 個區域</span>
      <button className="mc-button secondary-button" type="button" disabled={disabled || !rectangles.length}
        onClick={() => onChange(rectangles.slice(0, -1))}>復原上一區</button>
      <button className="mc-button secondary-button" type="button" disabled={disabled || !rectangles.length}
        onClick={() => onChange([])}>清除區域</button>
    </div>
    <details>
      <summary>用座標加入區域</summary>
      <div className="redaction-coordinates">
        {coordinateFields.map(([key, label]) => <label key={key}>{label}（%）
          <input className="mc-field" type="number" min="0" max="100" step="0.1" disabled={disabled}
            value={Number.isFinite(coordinates[key]) ? coordinates[key] : ""}
            onChange={event => { const value = event.currentTarget.valueAsNumber; setCoordinates(current => ({ ...current, [key]: value })); }} />
        </label>)}
      </div>
      <button className="mc-button secondary-button" type="button" disabled={!canAdd} onClick={addCoordinates}>加入遮蔽區域</button>
    </details>
    {message && <p className="error-banner" role="alert">{message}</p>}
  </>;
}
