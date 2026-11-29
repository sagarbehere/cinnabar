/**
 * npx tsx scripts/video/quickstart.ts --out <folder> [--today YYYY-MM-DD] [--cuts N] [--music <file>] [--voice <name>] [--reading <file>]
 *
 * Records the quickstart video (scenes.ts, under docs/video.md's rules): speaks each sentence, records the web app on a
 * fresh demo account paced to them, sets it as a window on a 16:9 canvas with its labels, and writes quickstart.mp4
 * (captions as a soft track), quickstart-captioned.mp4 (burned in), quickstart.vtt and quickstart.jpg to the folder.
 * Over its tolerated length it cuts the next beat in the script's cut order and records again (`--cuts N` starts with N
 * made). `--music` mixes a track under the voice, ducked. It starts and stops its own development server and browser,
 * and keeps its working files in a temporary folder it removes. `--today` pins the day the account and the app read.
 * `--voice` speaks in another of macOS's voices than PACING.voice (a version to compare: "Tom (Enhanced)"). `--reading`
 * takes a person's reading of the first sentences, in order, a pause between them (the script's numbered lines are in
 * lines.txt in the folder), cut into one clip a sentence; the sentences after it are spoken by the voice.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Browser } from '@playwright/test';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { arg } from '../lib/argv';
import { projectLinks } from '../lib/build-info';
import { REPO_ROOT } from '../lib/paths';
import { tempDir } from '../lib/temp-dir';
import {
  burnedArgs,
  CARD_FADE,
  FPS,
  levelArgs,
  measureArgs,
  narrationArgs,
  parseMeasured,
  pictureArgs,
  posterArgs,
  softArgs,
  type Overlay,
} from './assembly';
import { narrationClips, speak, splitReading } from './audio';
import {
  badgeHtml,
  captionHtml,
  chapterHtml,
  chipsHtml,
  endCardHtml,
  fontFace,
  matHtml,
  siteHost,
  titleHtml,
  veilHtml,
  type Look,
} from './cards';
import { demoExport } from './demo-account';
import { startDevServer } from './dev-server';
import { concatList } from './frames';
import { badgesOf, labelsOf, type Label } from './labels';
import { overlayScript } from './overlay';
import { LIMITS } from './pacing';
import { playBeats, prepareAccount, startCapture, type BeatScript, type Press } from './record';
import { BADGES_FROM, BEATS, CHIPS, CUTS, END_CARD, POSTER_BEATS, TAGLINE } from './scenes';
import {
  cuesOf,
  fitToLimit,
  layOut,
  lengthProblems,
  plannedLength,
  toVtt,
  wordsPerMinute,
  type Placed,
  posterBeat,
  scriptVersions,
  takeAgain,
} from './timeline';
import { captionOf, lineProblems, sayOf } from './words';
import { canvasFor } from './zoom';

/** The day the demo account is made on and the app is pinned to: a Wednesday, so Friday's deadline is two days off. */
export const DEMO_TODAY = '2026-12-02';
/** The app's window, in CSS pixels, and its pixel density: the frames are twice its size, sharp at the zooms used. */
const VIEW = { width: 1280, height: 800 };
const SCALE = 2;
/** The text size, points above the default 17px ([UI-94]): titles at 20px. */
const TEXT_STEPS = 3;
/** A key badge's fades (docs/video.md, "Pacing"). */
const BADGE_FADE = { in: 0.15, out: 0.2 };
const CANVAS = canvasFor({ width: 1920, height: 1080 }, VIEW, { share: 0.88, top: 20, titleBar: 40 });

const OUT_NEEDED = 'Name the folder to write to: --out <folder>';
const outArg = arg('--out', process.argv, { needs: OUT_NEEDED });
if (outArg === undefined) throw new Error(OUT_NEEDED);
const out = resolve(outArg);
const today = arg('--today', process.argv, { needs: 'Name the day: --today YYYY-MM-DD' }) ?? DEMO_TODAY;
if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error(`--today takes a day as YYYY-MM-DD, not “${today}”`);
const cutsArg = arg('--cuts', process.argv, { needs: 'Name how many cuts: --cuts N' }) ?? '0';
if (!/^\d+$/.test(cutsArg)) throw new Error(`--cuts takes a whole number, not “${cutsArg}”`);
const firstCuts = Number(cutsArg);
const musicArg = arg('--music', process.argv, { needs: 'Name the music file: --music <file>' });
const voiceArg = arg('--voice', process.argv, { needs: 'Name the voice: --voice "Tom (Enhanced)"' });
const readingArg = arg('--reading', process.argv, { needs: 'Name the recording: --reading <file>' });
mkdirSync(out, { recursive: true });
const ffmpeg = (args: string[]) =>
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });

using work = tempDir('video');

// Every version of the script the cuts can make: its limits checked, and each sentence spoken once.
const versions = scriptVersions(BEATS, CUTS);
const problems = [...new Set(versions.flat())].flatMap((b) => lineProblems(b.id, b.lines));
if (problems.length > 0) throw new Error(`the script breaks docs/video.md's limits:\n${problems.join('\n')}`);
// every sentence once, in order, numbered as a person reads them (`--reading`)
const sentences = [...new Map(versions.flat().flatMap((b) => b.lines.map((l) => [sayOf(l), captionOf(l)] as const)))];
writeFileSync(
  join(out, 'lines.txt'),
  sentences.map(([, caption], i) => `${String(i + 1).padStart(2)}  ${caption}`).join('\n') + '\n',
);
const read = readingArg ? splitReading(resolve(readingArg), work.path, sentences.length) : [];
console.log(`quickstart: speaking the sentences${read.length ? ` (the first ${read.length} from ${readingArg})` : ''}`);
const said = sentences.map(([s]) => s);
const clips = narrationClips(said, read, (s, i) => speak(s, `s${i}`, work.path, voiceArg));
const voices = new Map(said.map((s, i) => [s, clips[i] as { file: string; seconds: number }]));
const clipsOf = (b: BeatScript) => b.lines.map((l) => (voices.get(sayOf(l)) as { seconds: number }).seconds);
const estimate = (beats: readonly BeatScript[]) =>
  beats.reduce((t, b) => t + plannedLength(b.kind, { lines: b.lines, clips: clipsOf(b) }), 0);

const font = (pkg: string, file: string) =>
  readFileSync(join(REPO_ROOT, 'node_modules/@fontsource', pkg, 'files', file)).toString('base64');
const look: Look = {
  tokensCss: readFileSync(join(REPO_ROOT, 'packages/ui/tokens.css'), 'utf8'),
  fontFaces: [
    fontFace('Instrument Sans', 400, font('instrument-sans', 'instrument-sans-latin-400-normal.woff2')),
    fontFace('Instrument Sans', 500, font('instrument-sans', 'instrument-sans-latin-500-normal.woff2')),
    fontFace('Newsreader', 500, font('newsreader', 'newsreader-latin-500-normal.woff2')),
  ].join('\n'),
};

/** A page drawn to a PNG at the canvas's size. */
async function still(browser: Browser, html: string, file: string): Promise<string> {
  const page = await browser.newPage({ viewport: CANVAS.size, deviceScaleFactor: 1, colorScheme: 'light' });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, omitBackground: true });
  await page.close();
  return file;
}

/** One take of `beats`: its frames and the beats placed on the timeline. */
async function record(browser: Browser, url: string, beats: readonly BeatScript[], take: number) {
  const context = await browser.newContext({
    viewport: VIEW,
    deviceScaleFactor: SCALE,
    colorScheme: 'light',
    serviceWorkers: 'block',
    // The app takes its keys from the user agent: a Mac's, so the video shows ⌘ wherever it's recorded.
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  });
  try {
    await context.addInitScript({ content: overlayScript() });
    const page = await context.newPage();
    await prepareAccount(page, `${url}/?today=${today}`, await demoExport(today), TEXT_STEPS);
    const framesDir = join(work.path, `frames-${take}`);
    mkdirSync(framesDir);
    const capture = await startCapture(page, framesDir, { width: VIEW.width * SCALE, height: VIEW.height * SCALE });
    await page.waitForTimeout(500); // the first frame
    const state = {
      pointer: { x: 1150, y: 760 },
      zoom: { scale: 1, x: 0, y: 0 },
      settles: 0,
      view: VIEW,
      presses: [] as Press[],
      ringOn: false,
    };
    // a reload (the development server's, when a source file is saved mid-take) drops the zoom and the overlay
    let reloaded = false;
    page.on('load', () => (reloaded = true));
    const takes = await playBeats(page, beats, beats.map(clipsOf), state);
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
    return { frames, placed, start, presses: state.presses.map((p) => ({ label: p.label, at: p.at - start })) };
  } finally {
    await context.close();
  }
}

const labelHtml = (l: Label) =>
  l.kind === 'title'
    ? titleHtml(look, { name: APP_DISPLAY_NAME, tagline: TAGLINE }, CANVAS)
    : l.kind === 'veil'
      ? veilHtml(look, CANVAS)
      : l.kind === 'chapter'
        ? chapterHtml(look, l.text, CANVAS)
        : l.kind === 'badge'
          ? badgeHtml(look, l.text, CANVAS)
          : chipsHtml(
              look,
              CHIPS.map((c) => c.text),
              l.index,
              CANVAS,
            );

await using server = await startDevServer();
// Headless Chromium's screencast sends CSS-pixel frames unless the scale is forced on the whole browser.
const browser = await chromium.launch({ args: [`--force-device-scale-factor=${SCALE}`] });
try {
  let fit = fitToLimit(BEATS, CUTS, estimate, firstCuts);
  let taken = await (console.log(`quickstart: recording (${fit.cuts} cuts)`),
  record(browser, server.url, fit.beats, 0));
  let total = (taken.placed.at(-1) as Placed).end;
  while (takeAgain(total, fit.cuts, CUTS.length)) {
    fit = fitToLimit(BEATS, CUTS, () => 0, fit.cuts + 1);
    console.log(
      `quickstart: ${total.toFixed(1)} s is over ${LIMITS.toleratedSec} s; recording again with ${fit.cuts} cuts`,
    );
    taken = await record(browser, server.url, fit.beats, fit.cuts);
    total = (taken.placed.at(-1) as Placed).end;
  }
  const { frames, placed, start, presses } = taken;
  const over = lengthProblems(fit.beats, total);
  if (over.length > 0) throw new Error(`the video breaks docs/video.md's limits:\n${over.join('\n')}`);
  const card = placed.find((p) => p.kind === 'card' || p.kind === 'end') as Placed;
  const list = join(work.path, 'frames.ffconcat');
  writeFileSync(list, concatList(frames, start, start + card.start + CARD_FADE));

  console.log('quickstart: drawing the mat, the labels, the end card and the captions');
  const icon = readFileSync(join(REPO_ROOT, 'apps/app/src-tauri/icons/icon.png')).toString('base64');
  const website = projectLinks().website;
  const site = website === null ? null : siteHost(website); // a fork without a website: its end card without one
  const cardPng = await still(
    browser,
    endCardHtml(look, {
      name: APP_DISPLAY_NAME,
      site,
      ...END_CARD,
      iconSrc: `data:image/png;base64,${icon}`,
    }),
    join(work.path, 'card.png'),
  );
  const mat = await still(browser, matHtml(look, CANVAS, APP_DISPLAY_NAME), join(work.path, 'mat.png'));
  const overlays: Overlay[] = [];
  const badgesFrom = (placed.find((p) => p.id === BADGES_FROM) as Placed).start;
  for (const [i, l] of [...labelsOf(placed, CHIPS), ...badgesOf(presses, badgesFrom)].entries())
    overlays.push({
      file: await still(browser, labelHtml(l), join(work.path, `label-${i}.png`)),
      start: l.start,
      end: l.end,
      ...(l.kind === 'badge' ? { fade: BADGE_FADE } : {}),
    });
  const { cues, problems: reading } = cuesOf(placed);
  for (const p of reading) console.log(`quickstart: caption read too fast: ${p}`);
  const bands = [];
  for (const [i, cue] of cues.entries())
    bands.push({
      file: await still(browser, captionHtml(look, cue.text.split('\n'), CANVAS), join(work.path, `caption-${i}.png`)),
      cue,
    });

  console.log('quickstart: putting it together');
  const vtt = join(out, 'quickstart.vtt');
  writeFileSync(vtt, toVtt(cues));
  const narration = join(work.path, 'narration.wav');
  const clips = placed.flatMap((p) =>
    p.lines.map((l, i) => ({
      ...(voices.get(sayOf(l)) as { file: string }),
      at: p.sentences[i] as number,
      sec: p.clips[i] as number,
    })),
  );
  const raw = join(work.path, 'raw.wav');
  ffmpeg(narrationArgs(clips, total, raw, musicArg && resolve(musicArg)));
  const measured = spawnSync('ffmpeg', ['-hide_banner', ...measureArgs(raw)], { encoding: 'utf8' });
  if (measured.status !== 0) throw new Error(`ffmpeg couldn't measure the sound:\n${measured.stderr}`);
  ffmpeg(levelArgs(raw, parseMeasured(measured.stderr), total, narration));
  const picture = join(work.path, 'picture.mp4');
  ffmpeg(
    pictureArgs({
      frames: list,
      canvas: CANVAS,
      mat,
      overlays,
      card: cardPng,
      cardAt: card.start,
      totalSec: total,
      out: picture,
    }),
  );
  ffmpeg(softArgs({ picture, narration, vtt, out: join(out, 'quickstart.mp4') }));
  ffmpeg(burnedArgs({ picture, narration, bands, out: join(out, 'quickstart-captioned.mp4') }));
  // the quick-entry line with its preview ringed (docs/video.md, "Versions"): no ring on a word inside the line there
  // (or the parts' beat, when the cut order took the preview out)
  const poster = posterBeat(placed, POSTER_BEATS);
  ffmpeg(posterArgs(picture, poster.end - 0.4, join(out, 'quickstart.jpg')));

  const wpm = wordsPerMinute(fit.beats, total);
  console.log(
    `quickstart: ${total.toFixed(1)} s, ${wpm.toFixed(0)} words a minute, ${fit.cuts} cuts, ${frames.length} frames, written to ${out}`,
  );
  for (const p of placed)
    console.log(
      `  ${p.id.padEnd(9)} ${p.start.toFixed(2).padStart(6)}–${p.end.toFixed(2).padStart(6)}  ${p.lengthSec.toFixed(2).padStart(5)} s  voice ${p.clips.reduce((a, b) => a + b, 0).toFixed(2)} s`,
    );
} finally {
  await browser.close();
}
