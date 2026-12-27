/**
 * The recording's wiring: the screencast's frames to files (Chromium's `Page.startScreencast`, full quality, stamped), and
 * the stage a beat acts on: the pointer glides, clicks, keys pressed with their badge, typing at a human pace, the zoom
 * and the ring, each at a time in the beat's narration. The rules (timings, paths, labels, the zoom's geometry) live in
 * pacing.ts, timeline.ts, zoom.ts and keys.ts.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';
import type { ExportFile } from '../../packages/core/src/export';
import { importFile } from '../../tests/e2e/support/import';
import { onScriptClock, type Arrived, type Frame } from './frames';
import { badgeLabel, playwrightKeys } from './keys';
import { HOOKS, RING_FADE as RING_FADE_SEC } from './overlay';
import { PACING } from './pacing';
import {
  glide,
  keyDelays,
  plannedLength,
  beatLength,
  sentenceAt,
  spokenAt,
  type Beat,
  type Point,
  type Voiced,
} from './timeline';
import { sayOf } from './words';
import { clearLimits, clearOfText, unzoomed, zoomed, zoomOnto, type Rect, type Size, type Zoom } from './zoom';

const nowSec = () => Date.now() / 1000;
/** After the opening's zoom, before its clock starts: the screencast's frame of it has come. */
const OPENING_SETTLE_MS = 250;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, ms)));

/** The screencast running: the frames so far, and how to stop it. */
export interface Capture {
  /** Stops it; the frames, on the script's clock. */
  stop: () => Promise<Frame[]>;
}

/** Starts the screencast of `page` at its full pixel size, each frame written to `dir` as it comes. */
export async function startCapture(page: Page, dir: string, size: Size): Promise<Capture> {
  const cdp = await page.context().newCDPSession(page);
  const frames: Arrived[] = [];
  const acks: Promise<unknown>[] = []; // awaited when it stops, so a failed one is an error there
  cdp.on('Page.screencastFrame', (e) => {
    const arrival = nowSec();
    const file = join(dir, `f${String(frames.length).padStart(6, '0')}.jpg`);
    writeFileSync(file, Buffer.from(e.data, 'base64'));
    frames.push({ file, stamp: e.metadata.timestamp ?? arrival, arrival });
    acks.push(cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }));
  });
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 95,
    maxWidth: size.width,
    maxHeight: size.height,
    everyNthFrame: 1,
  });
  return {
    stop: async () => {
      await cdp.send('Page.stopScreencast');
      await Promise.all(acks);
      await cdp.detach();
      return onScriptClock(frames);
    },
  };
}

/**
 * Where a pointer goes on an element: its middle, near its start (a title's first words), or parked where what it
 * points at stays readable (docs/video.md, "Pacing"): right of its text at mid-height (`after`: a list's row or a
 * sidebar's item, so the arrow covers neither it nor the row below), or just below its start (`below`: a lone target).
 */
type Aim = 'middle' | 'start' | 'after' | 'below';
type Target = Locator | Point;
type Elements = Locator | readonly Locator[];
interface ZoomOptions {
  sec?: number;
  wait?: boolean;
  spotlight?: boolean;
  /** What shows stays inside this element's area (or this area on screen) where it can (the main column: no sliver of the sidebar). */
  within?: Locator | Rect;
}
/** A click's button, and how many in a row (2: a double-click). */
interface ClickOptions {
  button?: 'left' | 'right';
  count?: 1 | 2;
}

/** What a beat acts on. Times are seconds from the beat's start. */
interface Stage {
  page: Page;
  /** When `word` is spoken in this beat (the first sentence that says it). */
  word: (word: string) => number;
  /** When sentence `i`'s clip ends. */
  sentenceEnd: (i: number) => number;
  /** Waits until `sec`. */
  until: (sec: number) => Promise<void>;
  /** Glides the pointer onto `target`, arriving at `at` (or now, when it's past). */
  point: (target: Target, at?: number, aim?: Aim) => Promise<void>;
  /** Glides onto `target`, arriving a moment before `at`, and clicks it at `at` (right, or twice, when told). */
  click: (target: Locator, at?: number, aim?: Aim, o?: ClickOptions) => Promise<void>;
  /** Presses keys as the app writes them (`Shift+N`) at `at`, noting the press for its badge. */
  press: (keys: string, at?: number) => Promise<void>;
  /** Types `text` into the focused field at `cps` characters a second (PACING.typeCps unless given). */
  type: (text: string, cps?: number) => Promise<void>;
  /**
   * Zooms `scale` times onto `target` (the elements' area, or an area on screen; the whole page when none), over `sec`, waiting for it unless
   * told not to; with `spotlight`, what is around the area fades back once the zoom has settled.
   */
  zoom: (target: Elements | Rect | null, scale: number, o?: ZoomOptions) => Promise<void>;
  /** Takes the spotlight away (a list it framed may shrink under it). */
  clearSpotlight: () => Promise<void>;
  /** Rings `target` (the elements' area, or an area on screen), or takes the ring away; a ring on screen glides there. */
  ring: (target: Elements | Rect | null, at?: number) => Promise<void>;
  /** Fades out the toast on screen (it shows again with its next message). */
  hideToast: () => Promise<void>;
  /** Fades the pointer out now, where it is (left at a zoomed edge after a click), until it next moves. */
  restPointer: () => Promise<void>;
  /** Notes that `name` happened now (an answer arriving, its `text`), for a drawing timed to it (the social cut's chat). */
  mark: (name: string, text?: string) => void;
}

/** A beat and what happens on screen; the end card is drawn, not recorded. */
export interface BeatScript extends Beat {
  act?: (stage: Stage) => Promise<void>;
}

const STEP_MS = 16;

/** A key pressed: its badge's label, and when (seconds, the frames' clock). */
export interface Press {
  label: string;
  at: number;
}

/** Something a beat noted as it happened (`Stage.mark`): its name, what it carries, and when (seconds, the frames' clock). */
export interface Mark {
  name: string;
  text?: string;
  at: number;
}

/**
 * The stage's state kept across beats: where the pointer is, the zoom, when the last zoom settles (seconds, the frames'
 * clock: a zoom's end is a change on screen, held like any other), and the keys pressed so far.
 */
export interface StageState {
  pointer: Point;
  zoom: Zoom;
  settles: number;
  view: Size;
  presses: Press[];
  marks: Mark[];
  /** A ring is on screen (the next one glides there; none, it fades in). */
  ringOn: boolean;
}

async function boxOf(target: Locator): Promise<Rect> {
  const box = await target.boundingBox();
  if (!box) throw new Error(`nothing to point at: ${String(target)}`);
  return box;
}

/** The area the elements cover together, as seen on screen. */
async function areaOf(target: Elements): Promise<Rect> {
  const boxes = await Promise.all(('boundingBox' in target ? [target] : target).map(boxOf));
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  return { x, y, width: right - x, height: bottom - y };
}

/** How long a target must hold still before a ring is placed on it, and the longest it is waited for. */
const STILL = { stepMs: 80, maxMs: 2000 } as const;

/**
 * Waits until the elements' area holds still (the same twice, STILL.stepMs apart): a row just added or moved may still
 * be settling, and a ring measured then landed two rows off and stayed there. Past STILL.maxMs it throws.
 */
async function stillArea(target: Elements): Promise<void> {
  const same = (a: Rect, b: Rect) => (['x', 'y', 'width', 'height'] as const).every((k) => Math.abs(a[k] - b[k]) < 0.5);
  const deadline = Date.now() + STILL.maxMs;
  let last = await areaOf(target);
  for (;;) {
    await sleep(STILL.stepMs);
    const now = await areaOf(target);
    if (same(last, now)) return;
    if (Date.now() > deadline) throw new Error(`a ring's target kept moving: ${String(target)}`);
    last = now;
  }
}

/** The area the elements' text covers, as drawn (an element's box when it holds no text): a ring frames the words. */
async function textArea(target: Elements): Promise<Rect> {
  const boxes = await Promise.all(
    ('boundingBox' in target ? [target] : target).map((l) =>
      l.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const t = range.getBoundingClientRect();
        const r = t.width > 0 ? t : el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      }),
    ),
  );
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

async function targetPoint(target: Target, aim: Aim): Promise<Point> {
  if (!('boundingBox' in target)) return target;
  const box = await boxOf(target);
  if (aim === 'after') return { x: box.x + box.width + 8, y: box.y + box.height / 2 };
  const x = aim === 'middle' ? box.x + box.width / 2 : box.x + Math.min(box.width / 2, 40);
  return { x, y: aim === 'below' ? box.y + box.height + 4 : box.y + box.height / 2 };
}

/**
 * Every line of text the app shows (each text node's lines, the overlay's own left out), as drawn: cut to every
 * ancestor that clips it (an ellipsised filter, a scrolled list), and none where nothing of it shows (text for screen
 * readers alone); laid out, unzoomed.
 */
async function textLines(page: Page, zoom: Zoom): Promise<Rect[]> {
  const seen = await page.evaluate(() => {
    type Box = { x: number; y: number; width: number; height: number };
    /** The ancestors' boxes that clip what's inside them (an overflow other than visible, a clip path). */
    const clipsOf = (host: Element): DOMRect[] => {
      const clips: DOMRect[] = [];
      for (let a: Element | null = host; a && a !== document.body; a = a.parentElement) {
        const style = getComputedStyle(a);
        if (style.overflowX !== 'visible' || style.overflowY !== 'visible' || style.clipPath !== 'none')
          clips.push(a.getBoundingClientRect());
      }
      return clips;
    };
    /** A line's box cut to the clips, or none when nothing of it shows. */
    const clipped = (r: DOMRect, clips: readonly DOMRect[]): Box | null => {
      const left = Math.max(r.left, ...clips.map((c) => c.left));
      const top = Math.max(r.top, ...clips.map((c) => c.top));
      const right = Math.min(r.right, ...clips.map((c) => c.right));
      const bottom = Math.min(r.bottom, ...clips.map((c) => c.bottom));
      return right - left > 1 && bottom - top > 1
        ? { x: left, y: top, width: right - left, height: bottom - top }
        : null;
    };
    const shown = (host: Element | null): host is Element =>
      !!host &&
      !host.closest('[id^="video-"]') &&
      host.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const rects: Box[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const host = n.parentElement;
      if (!n.textContent?.trim() || !shown(host)) continue;
      const clips = clipsOf(host);
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        const box = clipped(r, clips);
        if (box) rects.push(box);
      }
    }
    return rects;
  });
  return seen.map((r) => unzoomed(r, zoom));
}

const call = (page: Page, hook: string, ...args: unknown[]) =>
  page.evaluate(
    ([h, a]) => (window as unknown as Record<string, (...x: unknown[]) => void>)[h as string]?.(...(a as unknown[])),
    [hook, args] as const,
  );

/** The zoom onto `target` (state.zoom updated), and the spotlight on it or none. */
async function zoomTo(
  page: Page,
  state: StageState,
  target: Elements | Rect | null,
  o: ZoomOptions & { scale: number },
) {
  const { scale, sec = PACING.zoomSec, wait = true, spotlight = false, within } = o;
  const whole = { x: 0, y: 0, ...state.view };
  await call(page, HOOKS.spot, null);
  const seen = async (t: Elements | Rect) => ('width' in t ? t : areaOf(t));
  const bounds = within && unzoomed('width' in within ? within : await areaOf(within), state.zoom);
  const area = target === null ? whole : unzoomed(await seen(target), state.zoom);
  const fitted = zoomOnto(area, scale, state.view, bounds);
  // docs/video.md, "Framing": no word or chip cut at the edges, where it would read as a fragment
  const to =
    fitted.scale > 1
      ? clearOfText(fitted, area, state.view, {
          texts: await textLines(page, state.zoom),
          limits: clearLimits(fitted.scale, scale),
        })
      : fitted;
  const moves = (['scale', 'x', 'y'] as const).some((k) => Math.abs(to[k] - state.zoom[k]) > 1e-3);
  state.zoom = to;
  if (moves) {
    // a zoom already where it's asked to be is no motion: nothing to wait for or to hold
    await call(page, HOOKS.zoom, to.scale, to.x, to.y, sec * 1000);
    state.settles = nowSec() + sec;
  }
  if (moves && (wait || spotlight)) await sleep(sec * 1000 + 50);
  // the spotlight once the zoom has settled: placed where the area ends up, it would sweep across the rows gliding
  // under it during the zoom
  if (spotlight && target !== null) await call(page, HOOKS.spot, zoomed(area, to));
}

/**
 * The pointer glides from `from` to `to` over PACING.glideSec, timed by the clock, not by counting steps: a move on a
 * heavy page (the view editor) is slow, and a glide that waited a step after each move ran twice its length; behind
 * time, it skips ahead along its path. A glide still over 1.3 times its length is logged.
 */
async function glideTo(page: Page, from: Point, to: Point): Promise<void> {
  const path = glide(from, to, Math.round((PACING.glideSec * 1000) / STEP_MS));
  const started = Date.now();
  for (let i = 0; i < path.length - 1;) {
    const p = path[i] as Point;
    await page.mouse.move(p.x, p.y);
    await sleep(started + (i + 1) * STEP_MS - Date.now());
    i = Math.max(i + 1, Math.floor((Date.now() - started) / STEP_MS));
  }
  await page.mouse.move(to.x, to.y);
  const took = (Date.now() - started) / 1000;
  if (took > PACING.glideSec * 1.3)
    console.log(`video: a glide took ${took.toFixed(2)} s, set to ${PACING.glideSec} s`);
}

function stageFor(page: Page, state: StageState, beat: Voiced & { start: number }): Stage {
  const until = (sec: number) => sleep((sec - (nowSec() - beat.start)) * 1000);
  const point = async (target: Target, at?: number, aim: Aim = 'middle') => {
    if (at !== undefined) await until(at - PACING.glideSec);
    const to = await targetPoint(target, aim); // where it is now: a row may have moved since the beat began
    await glideTo(page, state.pointer, to);
    state.pointer = to;
  };
  return {
    page,
    word: (w) => {
      const said = beat.lines.map(sayOf);
      const i = said.findIndex((s) => s.includes(w));
      if (i === -1) throw new Error(`“${w}” isn't in this beat: ${said.join(' ')}`);
      return sentenceAt(beat, i) + spokenAt(said[i] as string, w, beat.clips[i] as number);
    },
    sentenceEnd: (i) => sentenceAt(beat, i) + (beat.clips[i] as number),
    until,
    point,
    click: async (target, at, aim, o = {}) => {
      const { button = 'left', count = 1 } = o;
      await point(target, at === undefined ? undefined : at - 0.3, aim);
      if (at !== undefined) await until(at);
      for (let clickCount = 1; clickCount <= count; clickCount++) {
        if (clickCount > 1) await sleep(60);
        await page.mouse.down({ button, clickCount });
        await sleep(70);
        await page.mouse.up({ button, clickCount });
      }
    },
    press: async (keys, at) => {
      if (at !== undefined) await until(at);
      state.presses.push({ label: badgeLabel(keys), at: nowSec() });
      await page.keyboard.press(playwrightKeys(keys));
    },
    type: async (text, cps = PACING.typeCps) => {
      const delays = keyDelays(text, cps);
      for (const [i, ch] of [...text].entries()) {
        await page.keyboard.type(ch);
        await sleep(delays[i] as number);
      }
    },
    zoom: (target, scale, o = {}) => zoomTo(page, state, target, { ...o, scale }),
    clearSpotlight: async () => void (await call(page, HOOKS.spot, null)),
    ring: async (target, at) => {
      // its target still first, then set off early, to land on its word: by its glide when one is on screen, else by
      // its fade in (waiting for stillness after would make every ring late)
      if (target !== null && !('width' in target)) await stillArea(target);
      if (at !== undefined) await until(at - (state.ringOn ? PACING.ringSec : RING_FADE_SEC));
      state.ringOn = target !== null;
      await call(page, HOOKS.ring, target === null ? null : 'width' in target ? target : await textArea(target));
    },
    hideToast: async () => void (await call(page, HOOKS.hideToast)),
    restPointer: async () => void (await call(page, HOOKS.restPointer)),
    mark: (name, text) => void state.marks.push({ name, ...(text === undefined ? {} : { text }), at: nowSec() }),
  };
}

/** A beat as recorded: when it started (seconds, the frames' clock) and how long it took. */
export interface Take {
  start: number;
  lengthSec: number;
  /** When the picture stopped moving after the beat began: its zoom settled (0 when nothing zoomed). */
  stillSec: number;
}

/**
 * Plays each beat's act on `page` and holds it for its recorded length (its planned length, or its last change, an
 * act's step or a zoom settling, and the hold after it); the end card is left to be drawn. `clips[i]` are beat i's sentences' clip lengths. Logs a beat
 * that ran past its narration.
 */
export async function playBeats(
  page: Page,
  beats: readonly BeatScript[],
  clips: readonly (readonly number[])[],
  state: StageState,
): Promise<Take[]> {
  const takes: Take[] = [];
  for (const [i, b] of beats.entries()) {
    if (b.kind === 'card' || b.kind === 'end') break;
    const voiced = { lines: b.lines, clips: clips[i] as readonly number[] };
    const planned = plannedLength(b.kind, voiced, b.minSec);
    // the opening's act (its zoom, at once) before its clock starts, so its first frame is already framed
    if (b.kind === 'opening') {
      await b.act?.(stageFor(page, state, { ...voiced, start: nowSec() }));
      await sleep(OPENING_SETTLE_MS);
    }
    const start = nowSec();
    if (b.kind !== 'opening') await b.act?.(stageFor(page, state, { ...voiced, start }));
    const still = Math.max(0, state.settles - start);
    const length = beatLength(b.kind, planned, Math.max(nowSec(), state.settles) - start, still);
    if (length > planned + 0.05)
      console.log(`video: beat ${b.id} ran ${(length - planned).toFixed(1)} s past its narration`);
    await sleep((start + length - nowSec()) * 1000);
    takes.push({ start, lengthSec: nowSec() - start, stillSec: still });
  }
  return takes;
}

/**
 * Opens the app at `url` on a fresh account, imports `file` through Settings → Data as a person would ([EXP-02]), sets
 * the text size `steps` points larger with the palette's *Larger text* ([CMD-54]), and reloads, so the recording opens
 * on the account settled: its rows drawn (`shown`, a task Today lists, drawn), no toast, nothing selected.
 */
export async function prepareAccount(
  page: Page,
  url: string,
  file: ExportFile,
  o: { steps: number; shown: string },
): Promise<void> {
  const { steps, shown } = o;
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible({ timeout: 30_000 });
  await importFile(page, file); // the end-to-end tests' import, as a person makes it (Settings → Data)
  const settled = () =>
    expect(page.getByRole('treeitem', { name: new RegExp(`Complete ${shown}`) })).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await settled();
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press('Meta+k');
    await page.keyboard.type('Larger text');
    await page
      .getByRole('option', { name: /Larger text/ })
      .first()
      .waitFor();
    await page.keyboard.press('Enter');
  }
  await page.reload(); // the size is kept on the device
  await settled();
  await page.waitForTimeout(1000); // fonts and the first paints settle
}
