/**
 * What every video's recording shares (docs/video.md): the look of its drawings (the app's tokens and fonts), a drawing
 * made a still at the canvas's size, one take of the web app played beat by beat, and ffmpeg. Each video's own script
 * (quickstart.ts, social.ts) decides its beats, its timing, its labels and its files.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, Page } from '@playwright/test';
import { REPO_ROOT } from '../lib/paths';
import { CARD_FADE, FPS, type Overlay } from './assembly';
import { fontFace, type Look } from './cards';
import type { Frame } from './frames';
import { overlayScript } from './overlay';
import { playBeats, startCapture, type BeatScript, type Mark, type Press, type StageState } from './record';
import { layOut, plannedLength, type Placed, type Point } from './timeline';
import type { Size } from './zoom';

/** ffmpeg, quiet but for its errors. */
export const ffmpeg = (args: string[]): void =>
  void execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...args], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });

/** The drawings' look: the app's tokens and its fonts, inlined. */
export function videoLook(): Look {
  const font = (pkg: string, file: string) =>
    readFileSync(join(REPO_ROOT, 'node_modules/@fontsource', pkg, 'files', file)).toString('base64');
  return {
    tokensCss: readFileSync(join(REPO_ROOT, 'packages/ui/tokens.css'), 'utf8'),
    fontFaces: [
      fontFace('Instrument Sans', 400, font('instrument-sans', 'instrument-sans-latin-400-normal.woff2')),
      fontFace('Instrument Sans', 500, font('instrument-sans', 'instrument-sans-latin-500-normal.woff2')),
      fontFace('Newsreader', 500, font('newsreader', 'newsreader-latin-500-normal.woff2')),
      fontFace('JetBrains Mono', 400, font('jetbrains-mono', 'jetbrains-mono-latin-400-normal.woff2')),
    ].join('\n'),
  };
}

/** A page drawn to a PNG `size` large, its background transparent. */
export async function still(browser: Browser, html: string, file: string, size: Size): Promise<string> {
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1, colorScheme: 'light' });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, omitBackground: true });
  await page.close();
  return file;
}

/** Drawings over spans of the timeline, each made a still `size` large in `dir`. */
export async function overlaysOf(
  browser: Browser,
  drawn: readonly { html: string; start: number; end: number; fade?: Overlay['fade'] }[],
  dir: string,
  size: Size,
): Promise<Overlay[]> {
  const overlays: Overlay[] = [];
  for (const [i, d] of drawn.entries())
    overlays.push({
      file: await still(browser, d.html, join(dir, `label-${i}.png`), size),
      start: d.start,
      end: d.end,
      ...(d.fade ? { fade: d.fade } : {}),
    });
  return overlays;
}

/** One take to record: the app's address, its window, the account made ready before the capture, and the beats. */
export interface TakeSetup {
  url: string;
  /** The app's window in CSS pixels, and its pixel density: the frames are `scale` times its size. */
  view: Size;
  scale: number;
  /** Where the frames go (a folder `frames-<take>` is made in it). */
  dir: string;
  take: number;
  /** Makes the account ready on the page, before the first frame. */
  prepare: (page: Page) => Promise<void>;
  beats: readonly BeatScript[];
  /** Each beat's sentences' lengths: its voice's clips, or the time to read its captions. */
  clipsOf: (b: BeatScript) => readonly number[];
  /** Where the pointer starts. */
  pointer: Point;
  /** Where to save the screen as it was when a beat failed, to see why. */
  failShot?: string;
}

/** A take: its frames, its beats on the timeline, and its key presses and marks on the timeline (seconds from its start). */
export interface Taken {
  frames: Frame[];
  placed: Placed[];
  start: number;
  presses: Press[];
  marks: Mark[];
}

/** Records one take of `setup.beats` on the app in a new browser context. */
export async function recordTake(browser: Browser, setup: TakeSetup): Promise<Taken> {
  const { view, scale, beats, clipsOf } = setup;
  const context = await browser.newContext({
    viewport: view,
    deviceScaleFactor: scale,
    colorScheme: 'light',
    serviceWorkers: 'block',
    // The app takes its keys from the user agent: a Mac's, so the video shows ⌘ wherever it's recorded.
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  });
  try {
    // tsx compiles these scripts keeping functions' names (esbuild's keepNames): a named function inside a function
    // given to `page.evaluate` (record.ts's text measuring) then calls a `__name` helper the page doesn't have
    await context.addInitScript({ content: 'globalThis.__name ??= (f) => f;' });
    await context.addInitScript({ content: overlayScript() });
    const page = await context.newPage();
    await setup.prepare(page);
    const framesDir = join(setup.dir, `frames-${setup.take}`);
    mkdirSync(framesDir);
    const capture = await startCapture(page, framesDir, { width: view.width * scale, height: view.height * scale });
    await page.waitForTimeout(500); // the first frame
    const state: StageState = {
      pointer: setup.pointer,
      zoom: { scale: 1, x: 0, y: 0 },
      settles: 0,
      view,
      presses: [],
      marks: [],
      ringOn: false,
    };
    // a reload (the development server's, when a source file is saved mid-take) drops the zoom and the overlay
    let reloaded = false;
    page.on('load', () => (reloaded = true));
    const takes = await playBeats(page, beats, beats.map(clipsOf), state).catch(async (e: unknown) => {
      if (setup.failShot) await page.screenshot({ path: setup.failShot });
      throw e;
    });
    if (reloaded) throw new Error('the page reloaded during the take (a source file saved?): record again');
    await page.waitForTimeout(CARD_FADE * 1000 + 200); // frames under the fade into the end card
    const frames = await capture.stop();
    const placed = layOut(
      beats.map((b, i) => ({
        ...b,
        clips: clipsOf(b),
        lengthSec: takes[i]?.lengthSec ?? plannedLength(b.kind, { lines: b.lines, clips: clipsOf(b) }),
        ...(takes[i] ? { stillSec: takes[i].stillSec } : {}),
      })),
      FPS,
    );
    const start = (takes[0] as { start: number }).start;
    const onTimeline = <T extends { at: number }>(x: T): T => ({ ...x, at: x.at - start });
    return { frames, placed, start, presses: state.presses.map(onTimeline), marks: state.marks.map(onTimeline) };
  } finally {
    await context.close();
  }
}
