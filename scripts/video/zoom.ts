/**
 * The framing (docs/video.md, "Framing"): the app as a window on a 16:9 canvas with a caption band under it, and the
 * zoom onto an area of interest, a transform of the app's page (`translate(x, y) scale(s)`, from its top left corner)
 * that never shows past the page's edges.
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/** A zoom: the page drawn `scale` times larger, moved by `x`, `y` (CSS pixels of the viewport). */
export interface Zoom {
  scale: number;
  x: number;
  y: number;
}

export const NO_ZOOM: Zoom = { scale: 1, x: 0, y: 0 };

/** A rect seen on screen under `zoom` (an element's bounding box) as laid out on the page, unzoomed. */
export const unzoomed = (r: Rect, zoom: Zoom): Rect => ({
  x: (r.x - zoom.x) / zoom.scale,
  y: (r.y - zoom.y) / zoom.scale,
  width: r.width / zoom.scale,
  height: r.height / zoom.scale,
});

/** A rect laid out on the page (unzoomed) as seen on screen under `zoom`: `unzoomed`'s inverse. */
export const zoomed = (r: Rect, zoom: Zoom): Rect => ({
  x: r.x * zoom.scale + zoom.x,
  y: r.y * zoom.scale + zoom.y,
  width: r.width * zoom.scale,
  height: r.height * zoom.scale,
});

/** The share of the viewport an area may fill at most: a margin around it. */
const FILL = 0.9;

/**
 * The zoom that draws the page `scale` times larger with `area` (laid out, unzoomed) centred in the viewport: never so
 * large that the area doesn't fit with a margin, never under 1, and moved only as far as keeps the page covering the
 * viewport, so no edge past the page shows. With `within` (laid out), what shows stays inside it too, where it can, so
 * a zoom on the main column shows no sliver of the sidebar: zooming at least as far as fills the viewport with it,
 * when the scale asked for allows it and the area still fits whole (its margin given up).
 */
export function zoomOnto(area: Rect, scale: number, view: Size, within?: Rect): Zoom {
  const fits = Math.min((view.width * FILL) / area.width, (view.height * FILL) / area.height);
  // inside `within`, at least the scale that fills the viewport with it, when that is asked for and the area still fits
  const fills = within ? Math.max(view.width / within.width, view.height / within.height) : 1;
  const fitsWhole = Math.min(view.width / area.width, view.height / area.height);
  const s = Math.max(1, Math.min(scale, fits), fills <= Math.min(scale, fitsWhole) ? fills : 1);
  /** `v` kept where the page covers the viewport, and where only `[from, from + span)` shows, when that can be. */
  const clamp = (v: number, size: number, from?: number, span?: number) => {
    const page = Math.min(0, Math.max(size - s * size, v));
    if (from === undefined || span === undefined) return page;
    const lo = Math.max(size - s * size, size - s * (from + span));
    const hi = Math.min(0, -s * from);
    return lo > hi ? page : Math.min(hi, Math.max(lo, v));
  };
  return {
    scale: s,
    x: clamp(view.width / 2 - s * (area.x + area.width / 2), view.width, within?.x, within?.width),
    y: clamp(view.height / 2 - s * (area.y + area.height / 2), view.height, within?.y, within?.height),
  };
}

/** The canvas: the video's frame, the app's window on it (its title bar above the app), and the caption band under it. */
export interface Canvas {
  size: Size;
  /** The window, its title bar included. */
  frame: Rect;
  /** Where the app is drawn: the window under its title bar. */
  window: Rect;
  band: Rect;
}

/** `v` rounded to an even number of pixels. */
const even = (v: number) => 2 * Math.round(v / 2);

/**
 * The window placed on a canvas of `size`: `share` of its height with its title bar (`titleBar` pixels), the app in its
 * proportions (`app`) under the bar, centred across, `top` pixels from the top; the band is what is left below it.
 * The window's place and size are even numbers of pixels: the video's colour comes in 2×2 blocks (yuv420), so ffmpeg
 * draws a window at an odd place a pixel off, and a column of the black under it showed at its edge.
 */
export function canvasFor(size: Size, app: Size, o: { share: number; top: number; titleBar: number }): Canvas {
  const height = even(size.height * o.share - o.titleBar);
  const width = even((height * app.width) / app.height);
  const x = even((size.width - width) / 2);
  if ((o.top + o.titleBar) % 2 !== 0) throw new Error('the window’s top must be an even number of pixels');
  const window = { x, y: o.top + o.titleBar, width, height };
  const bandTop = window.y + window.height;
  return {
    size,
    frame: { x, y: o.top, width, height: height + o.titleBar },
    window,
    band: { x: 0, y: bandTop, width: size.width, height: size.height - bandTop },
  };
}

/**
 * How far a zoom may move in to clear a word at its edge (docs/video.md, "Framing": zooms are 1.4–1.8×): never below its
 * fit, to 1.8× (or the scale asked for, if more), and never more than 1.15 times the scale asked for (a zoom asked 1.4×
 * otherwise reached 1.7×).
 */
export const clearLimits = (fittedScale: number, askedScale: number) => ({
  min: fittedScale,
  max: Math.min(Math.max(askedScale, 1.8), askedScale * 1.15),
});

/** The page area a zoom shows (laid out, unzoomed). */
export const shownBy = (z: Zoom, view: Size): Rect => unzoomed({ x: 0, y: 0, ...view }, z);

/** Room left between an edge and the text it clears, page pixels. */
const CLEAR = 6;

const overlaps = (a: number, aSpan: number, b: number, bSpan: number) => a < b + bSpan && b < a + aSpan;

/**
 * `z` moved so no text (`texts`: each line of text on the page, laid out) is cut by its edges, which would read as a
 * fragment (docs/video.md, "Framing"): a left or right edge across a text moves inward past it (the zoom grows), or,
 * when that would cut into `area`, outward to take it whole (the zoom shrinks); then a top or bottom edge across a line
 * slides, the scale kept, to the gap beside it, the way that keeps `area` whole. Never below 1, never past the page;
 * the scale kept within `limits` and to what shows `area` whole: a side edge that would need more stays where it is.
 */
export function clearOfText(
  z: Zoom,
  area: Rect,
  view: Size,
  o: { texts: readonly Rect[]; limits?: { min: number; max: number } },
): Zoom {
  const { texts, limits = { min: 1, max: Infinity } } = o;
  const most = Math.min(limits.max, view.width / area.width, view.height / area.height);
  let { scale, x, y } = z;
  const clampX = (v: number) => Math.min(0, Math.max(view.width - scale * view.width, v));
  const clampY = (v: number) => Math.min(0, Math.max(view.height - scale * view.height, v));
  for (let round = 0; round < 4; round++) {
    const shown = shownBy({ scale, x, y }, view);
    const band = texts.filter((t) => overlaps(t.y, t.height, shown.y, shown.height));
    let left = shown.x;
    let right = shown.x + shown.width;
    const cutRight = band.find((t) => t.x < right && right < t.x + t.width);
    if (cutRight)
      right = cutRight.x - CLEAR >= area.x + area.width ? cutRight.x - CLEAR : cutRight.x + cutRight.width + CLEAR;
    const cutLeft = band.find((t) => t.x < left && left < t.x + t.width);
    if (cutLeft)
      left = cutLeft.x + cutLeft.width + CLEAR <= area.x ? cutLeft.x + cutLeft.width + CLEAR : cutLeft.x - CLEAR;
    if (!cutRight && !cutLeft) break;
    const next = Math.max(1, view.width / (right - left));
    if (next < limits.min - 1e-6 || next > most + 1e-6) break; // past its limits: the edge stays
    const middle = shown.y + shown.height / 2;
    scale = next;
    x = clampX(-scale * left);
    y = clampY(view.height / 2 - scale * middle);
  }
  const shown = shownBy({ scale, x, y }, view);
  const across = texts.filter((t) => overlaps(t.x, t.width, shown.x, shown.width));
  const top = across.find((t) => t.y < shown.y && shown.y < t.y + t.height);
  const bottom = across.find((t) => t.y < shown.y + shown.height && shown.y + shown.height < t.y + t.height);
  // a slide in page pixels: down past a line cut at the top (or up to take it whole when the area needs the room)
  let slide = 0;
  if (top)
    slide = top.y + top.height + CLEAR <= area.y ? top.y + top.height + CLEAR - shown.y : top.y - CLEAR - shown.y;
  else if (bottom) {
    const end = shown.y + shown.height;
    slide = bottom.y - CLEAR >= area.y + area.height ? bottom.y - CLEAR - end : bottom.y + bottom.height + CLEAR - end;
  }
  return { scale, x: clampX(x), y: clampY(y - slide * scale) };
}
