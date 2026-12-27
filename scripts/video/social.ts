/**
 * npx tsx scripts/video/social.ts --out <folder>
 *
 * Records the social cut (social-scenes.ts, under docs/video.md's rules, "The social cut"): a silent 4:5 clip with its
 * captions burned in, of the web app on a fresh demo account synced through a relay of its own, with a real agent
 * joined to it and Claude asked through that agent (assistant.ts). Writes social.mp4 and social.jpg to the folder. It
 * starts and stops its own relay, development server, agent and browser, and keeps its working files in a temporary
 * folder it removes. The day is today's: the assistant reads the real clock, so the account's dates are relative to it.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { localIsoDate, systemClock } from '../../packages/core/src/clock';
import { syncThisAccount } from '../../tests/e2e/support/sync';
import { startTestRelay } from '../../tests/sync/relay';
import { arg } from '../lib/argv';
import { projectLinks } from '../lib/build-info';
import { REPO_ROOT } from '../lib/paths';
import { tempDir } from '../lib/temp-dir';
import { burnedArgs, CARD_FADE, LABEL_FADE, pictureArgs, posterArgs } from './assembly';
import { startAssistant, type Assistant } from './assistant';
import { captionHtml, endCardHtml, matHtml, siteHost, terminalHtml, titleHtml } from './cards';
import { sessionSpans } from './chat';
import { MOVE_HOUSE_TASKS, demoExport } from './demo-account';
import { startDevServer } from './dev-server';
import { concatList } from './frames';
import { CAPTIONS, SOCIAL } from './pacing';
import { ffmpeg, overlaysOf, recordTake, still, videoLook } from './production';
import { prepareAccount, type BeatScript } from './record';
import { END_CARD, HOOK, OPENING_VIEW, PINNED, socialBeats, type Asking } from './social-scenes';
import { cuesOf, type Placed } from './timeline';
import { captionOf } from './words';
import { canvasFor } from './zoom';

/**
 * The app's window in CSS pixels (4:5, wide enough for the sidebar beside the list, and for a view's title at the largest
 * text size: at 760 "Move house" was cut), and its pixel density.
 */
const VIEW = { width: 800, height: 1000 };
const SCALE = 2;
/** The text size, points above the default 17px ([UI-94]): its largest, 24px titles, for a phone's small screen. */
const TEXT_STEPS = 7;
/** The canvas: 4:5 (docs/video.md, "Versions"), the window as the quickstart frames it. */
const CANVAS = canvasFor({ width: 1080, height: 1350 }, VIEW, { share: 0.88, top: 20, titleBar: 40 });
/** The shortest a caption is held, however short its words. */
const MIN_READ_SEC = 1.6;
/** A change from one picture to the next, with no fade. */
const CUT = 0;
/** The assistant's window's title, and how Claude was run, said muted under it with its key's limits. */
const TERMINAL_TITLE = 'Claude Code';
const CLAUDE_RUN = 'claude -p · Sonnet · tools: cinnabar only';

const OUT_NEEDED = 'Name the folder to write to: --out <folder>';
const outArg = arg('--out', process.argv, { needs: OUT_NEEDED });
if (outArg === undefined) throw new Error(OUT_NEEDED);
const out = resolve(outArg);
mkdirSync(out, { recursive: true });
const today = localIsoDate(systemClock.now(), Intl.DateTimeFormat().resolvedOptions().timeZone);

/** A silent beat's "clips": each caption held as long as it takes to read (docs/video.md, "Captions"). */
const clipsOf = (b: BeatScript) => b.lines.map((l) => Math.max(MIN_READ_SEC, captionOf(l).length / CAPTIONS.cps));

using work = tempDir('video');
const look = videoLook();
const relay = await startTestRelay();
await using server = await startDevServer();
const browser = await chromium.launch({ args: [`--force-device-scale-factor=${SCALE}`] });
// the assistant joins once the account syncs, before the first frame; the beats ask it through this
let assistant: Assistant | undefined;
const asking: Asking = {
  ask: (prompt, o) => {
    if (!assistant) throw new Error('the assistant was asked before it joined');
    return assistant.ask(prompt, o);
  },
};

/** The demo account imported, synced through the relay, the agent joined to it, and the opening view on screen. */
async function prepare(page: Page): Promise<void> {
  await prepareAccount(page, `${server.url}/`, await demoExport(today, MOVE_HOUSE_TASKS, PINNED), {
    steps: TEXT_STEPS,
    shown: 'Water the plants',
  });
  const phrase = await syncThisAccount(page, relay.url);
  console.log('social: the account syncs; joining the agent');
  assistant = await startAssistant({ phrase, relay: relay.url });
  await page.keyboard.press('Escape'); // Settings, where setting up sync left it
  await page
    .getByRole('navigation')
    .getByRole('button', { name: new RegExp(`^${OPENING_VIEW}`) })
    .click();
  await page.getByRole('heading', { name: OPENING_VIEW, level: 1 }).waitFor();
  await page.mouse.move(VIEW.width - 40, VIEW.height - 40);
  await page.waitForTimeout(2000); // the sync's toasts gone, the rows settled
}

try {
  const beats = socialBeats(asking);
  console.log('social: recording');
  const taken = await recordTake(browser, {
    view: VIEW,
    scale: SCALE,
    dir: work.path,
    take: 0,
    prepare,
    beats,
    clipsOf,
    pointer: { x: VIEW.width - 60, y: VIEW.height - 60 },
    failShot: join(out, 'failed.png'),
  });
  const { frames, placed, start, marks } = taken;
  // the relay's errors during the take (the agent's and the page's sync): a take that hid one isn't kept
  const relayErrors = relay.takeErrors();
  if (relayErrors.length > 0) throw new Error(`the relay failed during the take:\n${relayErrors.join('\n')}`);
  const total = (placed.at(-1) as Placed).end;
  for (const p of placed)
    console.log(
      `  ${p.id.padEnd(7)} ${p.start.toFixed(2).padStart(6)}–${p.end.toFixed(2).padStart(6)}  ${p.lengthSec.toFixed(2).padStart(5)} s`,
    );
  for (const m of marks) console.log(`  ${m.at.toFixed(2).padStart(6)}  ${m.name}${m.text ? `: ${m.text}` : ''}`);
  if (total > SOCIAL.toleratedSec)
    throw new Error(`${total.toFixed(1)} s long, at most ${SOCIAL.toleratedSec}: shorten a beat in social-scenes.ts`);
  const card = placed.find((p) => p.kind === 'end') as Placed;
  const list = join(work.path, 'frames.ffconcat');
  writeFileSync(list, concatList(frames, start, start + card.start + CARD_FADE));

  console.log('social: drawing the mat, the hook, the chat, the end card and the captions');
  const icon = readFileSync(join(REPO_ROOT, 'apps/app/src-tauri/icons/icon.png')).toString('base64');
  const website = projectLinks().website;
  const cardPng = await still(
    browser,
    endCardHtml(look, {
      name: APP_DISPLAY_NAME,
      site: website === null ? null : siteHost(website),
      ...END_CARD,
      iconSrc: `data:image/png;base64,${icon}`,
    }),
    join(work.path, 'card.png'),
    CANVAS.size,
  );
  const mat = await still(browser, matHtml(look, CANVAS, APP_DISPLAY_NAME), join(work.path, 'mat.png'), CANVAS.size);
  // the hook from the first frame (docs/video.md, "Versions") to the opening's end
  const opening = placed[0] as Placed;
  const session = sessionSpans(marks, placed);
  if (!assistant) throw new Error('the take ended without the assistant');
  // the hook's "within limits you set", shown: the key's own preset and hourly ceiling, as the clip made it
  const terminal = {
    title: TERMINAL_TITLE,
    command: [CLAUDE_RUN, `limits: ${assistant.key.preset} preset, ≤ ${assistant.key.ceiling} tasks changed an hour`],
  };
  const overlays = await overlaysOf(
    browser,
    [
      {
        html: titleHtml(look, { name: APP_DISPLAY_NAME, tagline: HOOK }, CANVAS),
        start: 0,
        end: opening.end,
        fade: { in: CUT, out: LABEL_FADE }, // whole on the first frame; gone before the first motion
      },
      // one window whose lines change: only its first picture fades in and its last fades out (a fade at each change
      // made the whole window dip)
      ...session.map((c, i) => ({
        html: terminalHtml(look, c.lines, CANVAS, terminal),
        start: c.start,
        end: c.end,
        fade: { in: i === 0 ? LABEL_FADE : CUT, out: i === session.length - 1 ? LABEL_FADE : CUT },
      })),
    ],
    work.path,
    CANVAS.size,
  );
  // one caption a beat, held until its beat ends: a beat's action often outlasts its reading time
  // (cuesOf gives one cue a sentence, in order: each paired with its own sentence's beat)
  const beatOfCue = placed.flatMap((p) => p.lines.map(() => p));
  const { cues: read, problems } = cuesOf(placed);
  const cues = read.map((c, i) => ({ ...c, end: Math.max(c.end, (beatOfCue[i] as Placed).end - 0.1) }));
  for (const p of problems) console.log(`social: caption read too fast: ${p}`);
  const bands = [];
  for (const [i, cue] of cues.entries())
    bands.push({
      file: await still(
        browser,
        captionHtml(look, cue.text.split('\n'), CANVAS),
        join(work.path, `caption-${i}.png`),
        CANVAS.size,
      ),
      cue,
    });

  console.log('social: putting it together');
  const silence = join(work.path, 'silence.wav');
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', total.toFixed(3), silence]);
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
  ffmpeg(burnedArgs({ picture, narration: silence, bands, out: join(out, 'social.mp4') }));
  // the poster: the request, Claude's call that makes the change, and the change ringed in the list
  const made = marks.filter((m) => m.name === 'tool:add').at(-1);
  ffmpeg(posterArgs(picture, made ? made.at + 1.2 : 1, join(out, 'social.jpg')));

  console.log(
    `social: ${total.toFixed(1)} s (aimed at ${SOCIAL.lengthSec}), ${frames.length} frames, written to ${out}`,
  );
} finally {
  await assistant?.[Symbol.asyncDispose]();
  await browser.close();
  await relay.close();
}
