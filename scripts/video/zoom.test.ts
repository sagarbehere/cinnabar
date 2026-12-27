import { describe, expect, it } from 'vitest';
import { canvasFor, clearOfText, NO_ZOOM, shownBy, unzoomed, zoomed, zoomOnto, clearLimits } from './zoom';

const view = { width: 1280, height: 800 };

describe('the framing', () => {
  it('places the app’s window on a 16:9 canvas in its proportions, its title bar above, the caption band under it', () => {
    const c = canvasFor({ width: 1920, height: 1080 }, view, { share: 0.88, top: 20, titleBar: 40 });
    expect(c.frame).toEqual({ x: 232, y: 20, width: 1456, height: 950 });
    expect(c.window).toEqual({ x: 232, y: 60, width: 1456, height: 910 });
    expect(c.band).toEqual({ x: 0, y: 970, width: 1920, height: 110 });
  });

  it('places the window on even pixels, whatever the canvas, since ffmpeg draws an odd place a pixel off', () => {
    const c = canvasFor(
      { width: 1080, height: 1350 },
      { width: 760, height: 950 },
      { share: 0.88, top: 20, titleBar: 40 },
    );
    expect(c.window).toEqual({ x: 82, y: 60, width: 918, height: 1148 }); // centred at 81, rounded to even
    for (const v of Object.values(c.window)) expect(v % 2).toBe(0);
    expect(() => canvasFor({ width: 1080, height: 1350 }, view, { share: 0.88, top: 21, titleBar: 40 })).toThrow(
      'even',
    );
  });

  it('centres the area of interest at the scale asked', () => {
    const z = zoomOnto({ x: 540, y: 300, width: 200, height: 200 }, 2, view);
    expect(z).toEqual({ scale: 2, x: 640 - 2 * 640, y: 400 - 2 * 400 });
  });

  it('never shows past the page’s edges: an area at a corner moves only as far as the page allows', () => {
    expect(zoomOnto({ x: 0, y: 0, width: 50, height: 50 }, 1.6, view)).toEqual({ scale: 1.6, x: 0, y: 0 });
    const z = zoomOnto({ x: 1230, y: 750, width: 50, height: 50 }, 1.6, view);
    expect([z.x, z.y].map((v) => Math.round(v))).toEqual([-768, -480]);
    expect(zoomOnto({ x: 0, y: 0, ...view }, 0.5, view)).toEqual(NO_ZOOM); // never smaller than the window
  });

  it('zooms no further than lets the whole area fit with a margin', () => {
    const wide = { x: 300, y: 380, width: 960, height: 40 }; // a full row
    expect(zoomOnto(wide, 1.6, view).scale).toBeCloseTo((1280 * 0.9) / 960);
    expect(zoomOnto({ x: 0, y: 0, ...view }, 1.6, view).scale).toBe(1);
  });

  it('keeps what shows inside the area it is told to stay within, where it fits there', () => {
    const main = { x: 248, y: 0, width: 1032, height: 800 };
    const z = zoomOnto({ x: 300, y: 300, width: 300, height: 100 }, 1.6, view, main);
    expect(-z.x / z.scale).toBeCloseTo(248); // the left edge at the main column's, no sidebar sliver
    expect(zoomOnto({ x: 300, y: 300, width: 300, height: 100 }, 1.6, view).x).toBeGreaterThan(z.x);
    const tooNarrow = { x: 248, y: 0, width: 400, height: 800 }; // can't hold what shows: the page alone bounds it
    expect(zoomOnto({ x: 300, y: 300, width: 300, height: 100 }, 1.6, view, tooNarrow)).toEqual(
      zoomOnto({ x: 300, y: 300, width: 300, height: 100 }, 1.6, view),
    );
  });

  it('zooms far enough to fill the viewport with the area to stay within, when that is asked for and the area fits', () => {
    const main = { x: 248, y: 0, width: 1032, height: 800 };
    const list = { x: 290, y: 20, width: 950, height: 580 }; // fits with a margin only at 1.21: 1.24 fills the column
    const z = zoomOnto(list, 1.35, view, main);
    expect(z.scale).toBeCloseTo(1280 / 1032);
    expect(-z.x / z.scale).toBeCloseTo(248);
    expect(zoomOnto(list, 1.1, view, main).scale).toBe(1.1); // never further than asked
    expect(zoomOnto({ ...list, width: 1100 }, 1.35, view, main).scale).toBeLessThan(1280 / 1032); // nor than fits
  });

  it('reads an element’s box seen under a zoom back to where it is laid out', () => {
    const z = { scale: 2, x: -100, y: -50 };
    expect(unzoomed({ x: 100, y: 150, width: 40, height: 20 }, z)).toEqual({ x: 100, y: 100, width: 20, height: 10 });
    expect(zoomed({ x: 100, y: 100, width: 20, height: 10 }, z)).toEqual({ x: 100, y: 150, width: 40, height: 20 });
  });
});

describe('a zoom clear of text at its edges', () => {
  const area = { x: 400, y: 300, width: 300, height: 100 };
  it('pulls a right edge in past a chip it would cut, zooming further; leaves a zoom that cuts nothing as it was', () => {
    const z = zoomOnto(area, 1.6, view); // shows x 150–950
    const chip = { x: 900, y: 340, width: 120, height: 20 };
    const clear = clearOfText(z, area, view, { texts: [chip] });
    const shown = shownBy(clear, view);
    expect(shown.x + shown.width).toBeLessThanOrEqual(chip.x);
    expect(shown.x).toBeLessThanOrEqual(area.x);
    expect(clear.scale).toBeGreaterThan(1.6);
    expect(clearOfText(z, area, view, { texts: [{ x: 760, y: 340, width: 100, height: 20 }] })).toEqual(z);
  });

  it('takes a text whole when moving the edge inward would cut into the area', () => {
    const z = zoomOnto(area, 1.6, view);
    const title = { x: 650, y: 340, width: 400, height: 20 }; // starts inside the area, runs past the edge
    const shown = shownBy(clearOfText(z, area, view, { texts: [title] }), view);
    expect(shown.x + shown.width).toBeGreaterThanOrEqual(title.x + title.width);
  });

  it('slides a top edge that cuts a line to the gap below it, the scale kept', () => {
    const z = zoomOnto(area, 1.6, view); // shows y 100–600
    const heading = { x: 500, y: 90, width: 200, height: 24 };
    const clear = clearOfText(z, area, view, { texts: [heading] });
    expect(clear.scale).toBe(z.scale);
    expect(shownBy(clear, view).y).toBeGreaterThanOrEqual(heading.y + heading.height);
  });
});

describe('a zoom clear of text, within its limits', () => {
  const area = { x: 400, y: 300, width: 300, height: 100 };
  it('never shrinks below its floor for a text too wide to take whole, nor grows past its ceiling; the area stays whole', () => {
    const z = zoomOnto(area, 1.6, view);
    const wide = { x: 650, y: 340, width: 600, height: 20 }; // from inside the area to past the edge: only shrinking clears it
    expect(clearOfText(z, area, view, { texts: [wide], limits: { min: z.scale, max: 1.8 } })).toEqual(z);
    const chip = { x: 760, y: 340, width: 300, height: 20 }; // just past the area: clearing it needs about 2.2×
    const clear = clearOfText(z, area, view, { texts: [chip], limits: { min: z.scale, max: 1.8 } });
    expect(clear).toEqual(z);
    const shown = shownBy(
      clearOfText(z, area, view, {
        texts: [{ x: 900, y: 340, width: 120, height: 20 }],
        limits: { min: 1.6, max: 1.8 },
      }),
      view,
    );
    expect(shown.x <= area.x && shown.x + shown.width >= area.x + area.width).toBe(true);
  });
});

describe('how far a zoom may move in to clear a word', () => {
  it('never below its fit, to 1.8× or the scale asked, and at most 1.15 times that', () => {
    expect(clearLimits(1.5, 1.6)).toEqual({ min: 1.5, max: 1.8 });
    expect(clearLimits(1.4, 1.4).max).toBeCloseTo(1.61);
    expect(clearLimits(1.9, 1.9).max).toBeCloseTo(1.9);
  });
});
