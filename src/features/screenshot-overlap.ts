export interface ScreenshotSample {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

export type StitchSize = { width: number; height: number };

const MIN_OVERLAP = 12;
const MIN_VISIBLE_ROWS = 12;
const SAMPLE_ROWS = 12;

export function alignScreenshots(sizes: readonly StitchSize[], maxWidth = 2400) {
  const width = Math.min(maxWidth, ...sizes.map(size => size.width));
  return { width, heights: sizes.map(size => Math.max(1, Math.round(size.height * width / size.width))) };
}

export function overlapLimit(previousHeight: number, nextHeight: number): number {
  return Math.max(0, Math.min(previousHeight - 1, nextHeight - MIN_VISIBLE_ROWS));
}

function evaluateMatch(previous: ScreenshotSample, next: ScreenshotSample, overlap: number) {
  let loss = 0;
  let contrast = 0;
  let count = 0;
  const left = Math.floor(previous.width / 10);
  for (let row = 1; row <= SAMPLE_ROWS; row++) {
    const y = Math.floor(row * overlap / (SAMPLE_ROWS + 1));
    const aRow = (previous.height - overlap + y) * previous.width * 4;
    const adjacentRow = y + 1 < overlap ? previous.width * 4 : 0;
    const bRow = y * next.width * 4;
    for (let column = left; column < previous.width - left; column++) {
      const a = aRow + column * 4;
      const b = bRow + column * 4;
      for (let channel = 0; channel < 3; channel++) {
        loss += Math.abs(previous.rgba[a + channel] - next.rgba[b + channel]);
        const neighbor = a + adjacentRow + 4 + channel;
        contrast += Math.abs(previous.rgba[a + channel] - previous.rgba[neighbor]);
        count++;
      }
    }
  }
  return { overlap, loss: loss / count, contrast: contrast / count };
}

/** Finds a distinctive match between the previous bottom and the next top in output pixels. */
export function findScreenshotOverlap(previous: ScreenshotSample, next: ScreenshotSample): number | null {
  if (previous.width !== next.width || previous.width < 4) return null;
  const upper = overlapLimit(previous.height, next.height);
  const lower = Math.max(MIN_OVERLAP, Math.floor(Math.min(previous.height, next.height) * .025));
  if (upper < lower) return null;
  // Scanning every row preserves exact seams even when adjacent scrolling offsets differ by one pixel.
  const matches: ReturnType<typeof evaluateMatch>[] = [];
  for (let overlap = lower; overlap <= upper; overlap++) {
    const match = evaluateMatch(previous, next, overlap);
    if (match.contrast >= 4 && match.loss <= 10) matches.push(match);
  }
  matches.sort((a, b) => a.loss - b.loss);
  const best = matches[0];
  if (!best) return null;
  const alternative = matches.find(match => Math.abs(match.overlap - best.overlap) >= 8);
  if (alternative && alternative.loss - best.loss < 2.5) return null;
  return best.overlap;
}
