/**
 * The pictures the video draws itself, as pages the size of the canvas to screenshot: the mat around the app's window,
 * and its title bar, the caption in its band, a chapter's label, the opening title, the claims' chips and the end card, in the app's own
 * tokens (packages/ui/tokens.css, inlined: its fonts and colours). Layout as docs/video.md, "Framing" and "Captions"; the
 * sizes, radii and shadows are the 1080p canvas's, which no app screen has: docs/video.md's exception to tokens.css.
 */
import type { TermLine } from './chat';
import type { Canvas, Rect } from './zoom';

/** A site's address as written (`cinnabar.app`): the project's website (project-links.json); a fork without one has no end card. */
export function siteHost(url: string | null): string {
  if (url === null) throw new Error('project-links.json names no website for the end card');
  return new URL(url).host;
}

/** An `@font-face` rule for a font file given inline (base64 WOFF2). */
export const fontFace = (family: string, weight: number, woff2Base64: string): string =>
  `@font-face{font-family:'${family}';font-weight:${weight};font-style:normal;src:url(data:font/woff2;base64,${woff2Base64}) format('woff2')}`;

/** What every picture's page starts with: the app's tokens and its fonts. */
export interface Look {
  tokensCss: string;
  fontFaces: string;
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * The canvas: a soft gradient from the app's own colours (its warm off-whites, tinted with its red at the top left and
 * its blue at the bottom right), quieter than a flat colour.
 */
const CANVAS_BG = `radial-gradient(120% 90% at 15% 0%,color-mix(in srgb,var(--red) 11%,var(--side)),transparent 70%),
radial-gradient(110% 90% at 90% 100%,color-mix(in srgb,var(--acc) 8%,var(--bg)),transparent 70%),
color-mix(in srgb,var(--red) 4%,var(--side))`;
/**
 * The drawings' type and corners, at the 1080p canvas's size (docs/video.md: the video's own drawings are the one
 * exception to tokens.css's sizes; their colours and fonts are the app's tokens).
 */
const TYPE = {
  site: '500 112px/1 var(--font-display)',
  title: '500 96px/1 var(--font-display)',
  brand: '500 64px/1 var(--font-display)',
  chapter: '500 40px/1 var(--font-display)',
  action: '500 36px/1.2 var(--font-body)',
  line: '400 34px/1.2 var(--font-body)',
  badge: '600 34px/1.1 var(--font-body)',
  caption: '500 32px/1.3 var(--font-body)',
  terminal: '400 22px/1.4 var(--font-mono)',
  terminalCommand: '400 18px/1.2 var(--font-mono)',
  chip: '500 32px/1 var(--font-body)',
  windowTitle: '500 19px/1 var(--font-body)',
} as const;
const RADIUS = { pill: '999px', label: '14px', card: '22px', caption: '12px' } as const;

/** A soft shadow under what floats over the canvas or the app. */
const SHADOW =
  '0 18px 50px color-mix(in srgb,var(--shade) 18%,transparent),0 2px 8px color-mix(in srgb,var(--shade) 10%,transparent)';
/** A window's natural shadow, as macOS draws it: wide and soft, a closer one under it, and a hairline edge. */
const WINDOW_SHADOW =
  '0 30px 80px color-mix(in srgb,var(--shade) 24%,transparent),0 8px 22px color-mix(in srgb,var(--shade) 12%,transparent),0 0 0 1px color-mix(in srgb,var(--shade) 12%,transparent)';
/** A window's corners, as macOS rounds them. */
const WINDOW_RADIUS = 14;

const page = (look: Look, css: string, body: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>${look.tokensCss}\n${look.fontFaces}\nhtml,body{margin:0;width:100%;height:100%;background:transparent}\n${css}</style></head><body>${body}</body></html>`;

const at = (r: Rect) => `left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px`;

/** A rounded rectangle as an SVG path, only its bottom corners rounded. */
const bottomRounded = (r: Rect, radius: number) =>
  `M${r.x} ${r.y}H${r.x + r.width}V${r.y + r.height - radius}A${radius} ${radius} 0 0 1 ${r.x + r.width - radius} ${r.y + r.height}H${r.x + radius}A${radius} ${radius} 0 0 1 ${r.x} ${r.y + r.height - radius}Z`;

/**
 * The mat: the canvas's gradient everywhere but a hole where the app is drawn, the window's natural shadow around it,
 * and its title bar above the app: macOS's red, yellow and green buttons (in the app's own colours) and the app's
 * name, centred.
 */
export function matHtml(look: Look, canvas: Canvas, title: string): string {
  const { frame, window: app, size } = canvas;
  const bar = app.y - frame.y;
  const hole = `path(evenodd,'M0 0H${size.width}V${size.height}H0Z${bottomRounded(app, WINDOW_RADIUS)}')`;
  return page(
    look,
    `.bg{position:absolute;inset:0;background:${CANVAS_BG};clip-path:${hole}}
.shadow{position:absolute;${at(frame)};border-radius:${WINDOW_RADIUS}px;box-shadow:${WINDOW_SHADOW}}
.bar{position:absolute;left:${frame.x}px;top:${frame.y}px;width:${frame.width}px;height:${bar}px;box-sizing:border-box;
border-radius:${WINDOW_RADIUS}px ${WINDOW_RADIUS}px 0 0;background:color-mix(in srgb,var(--line) 45%,var(--side));
border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:center}
.lights{position:absolute;left:20px;top:0;height:100%;display:flex;align-items:center;gap:10px}
.lights i{width:15px;height:15px;border-radius:50%;box-shadow:inset 0 0 0 .5px color-mix(in srgb,var(--shade) 25%,transparent)}
.bar span{font:${TYPE.windowTitle};color:var(--mute)}`,
    `<div class="bg"></div><div class="shadow"></div><div class="bar"><div class="lights"><i style="background:var(--red)"></i><i style="background:var(--star)"></i><i style="background:var(--sync-ok)"></i></div><span>${escape(title)}</span></div>`,
  );
}

/** A caption, its lines given, centred in the band under the window: light text on a dark translucent box. */
export function captionHtml(look: Look, lines: readonly string[], canvas: Canvas): string {
  return page(
    look,
    `.band{position:absolute;${at(canvas.band)};display:flex;align-items:center;justify-content:center}
p{margin:0;padding:8px 22px 10px;border-radius:${RADIUS.caption};background:color-mix(in srgb,var(--shade) 75%,transparent);
color:var(--toast-ink);font:${TYPE.caption};text-align:center}`,
    `<div class="band"><p>${lines.map(escape).join('<br>')}</p></div>`,
  );
}

/**
 * A chapter's veil: the page's colour over the whole app, under its label: the chapter beat is still, and the veil keeps
 * a word of the app half covered by the label from reading as a fragment.
 */
export function veilHtml(look: Look, canvas: Canvas): string {
  return page(
    look,
    `.veil{position:absolute;${at(canvas.window)};border-radius:0 0 ${WINDOW_RADIUS}px ${WINDOW_RADIUS}px;
background:color-mix(in srgb,var(--bg) 62%,transparent)}`,
    '<div class="veil"></div>',
  );
}

/** A chapter's label (`2 · Break it down`) over the window's top left corner, its number in the app's red, over its veil. */
export function chapterHtml(look: Look, label: string, canvas: Canvas): string {
  const [number, name] = label.split(' · ');
  return page(
    look,
    `.label{position:absolute;left:${canvas.window.x + 28}px;top:${canvas.window.y + 28}px;padding:14px 26px 16px;
border-radius:${RADIUS.label};background:var(--pane);box-shadow:${SHADOW};font:${TYPE.chapter};color:var(--ink)}
b{font-weight:500;color:var(--red);margin-right:14px}`,
    `<div class="label"><b>${escape(number ?? '')}</b>${escape(name ?? '')}</div>`,
  );
}

/**
 * Half the widest caption box (CAPTIONS.lineChars characters at its 32px, and its padding), measured: a badge just right
 * of it sits beside any caption without covering it.
 */
const CAPTION_HALF = 360;
/** The space between the widest caption and a badge. */
const BADGE_GAP = 24;

/**
 * A key's badge in the caption band, just right of where the widest caption ends, so the eye reading the caption
 * catches it (at the window's edge it was 700px away from the caption); outside the window, so it covers nothing the
 * zoom shows.
 */
export function badgeHtml(look: Look, label: string, canvas: Canvas): string {
  const left = canvas.size.width / 2 + CAPTION_HALF + BADGE_GAP;
  return page(
    look,
    `.band{position:absolute;${at(canvas.band)};display:flex;align-items:center;padding-left:${left}px;box-sizing:border-box}
kbd{padding:10px 22px 12px;border-radius:${RADIUS.label};background:var(--toast);color:var(--toast-ink);box-shadow:${SHADOW};
font:${TYPE.badge};letter-spacing:.02em}`,
    `<div class="band"><kbd>${escape(label)}</kbd></div>`,
  );
}

/** The opening title over the middle of the window: the name, and the tagline under it. */
export function titleHtml(look: Look, o: { name: string; tagline: string }, canvas: Canvas): string {
  return page(
    look,
    `.w{position:absolute;${at(canvas.window)};display:flex;align-items:center;justify-content:center}
div.c{padding:40px 64px 44px;border-radius:${RADIUS.card};background:var(--pane);box-shadow:${SHADOW};text-align:center}
h1{font:${TYPE.title};margin:0 0 18px;color:var(--ink)}
p{font:${TYPE.line};margin:0;color:var(--mute)}`,
    // a tagline's line breaks kept: a long one breaks where its phrase does, never leaving a word or two alone
    `<div class="w"><div class="c"><h1>${escape(o.name)}</h1><p>${o.tagline.split('\n').map(escape).join('<br>')}</p></div></div>`,
  );
}

/**
 * The claims' chips in a row at the window's bottom left, chips up to `index` drawn (each picture draws the ones before
 * it too, so it fades in over the last), on a tray of the page's colour across the window's width from the first chip
 * on, so no text of the app shows between or beside them (a row's half-word beside the first chip read as a fragment).
 */
export function chipsHtml(look: Look, chips: readonly string[], index: number, canvas: Canvas): string {
  const spans = chips
    .slice(0, index + 1)
    .map((c) => `<span>${escape(c)}</span>`)
    .join('');
  return page(
    look,
    `div{position:absolute;left:${canvas.window.x + 22}px;width:${canvas.window.width - 44}px;box-sizing:border-box;top:${canvas.window.y + canvas.window.height - 110}px;display:flex;gap:14px;
padding:14px;border-radius:${RADIUS.pill};background:var(--bg);box-shadow:0 0 30px 22px var(--bg)}
span{padding:12px 24px 14px;border-radius:${RADIUS.pill};background:var(--pane);box-shadow:${SHADOW};color:var(--ink);
font:${TYPE.chip}}
span::before{content:'✓';color:var(--ok);margin-right:12px}`,
    `<div>${spans}</div>`,
  );
}

/**
 * The Claude Code window (docs/video.md, "The social cut"): a terminal of its own over the lower right of the app's
 * window, so it reads as the person's own assistant beside Cinnabar, not part of it, and the list's titles on the left
 * stay in view. Under its title, muted, how Claude was run (`command`: the window is drawn from Claude Code's event
 * stream, not a capture of its screen, and the limits its key was given); then its session's lines, newest at the
 * bottom, the oldest scrolled away whole when they don't fit: a request after the prompt's `>`, each tool call after `⏺`, the counter while Claude
 * works, the answer.
 */
export function terminalHtml(
  look: Look,
  lines: readonly TermLine[],
  canvas: Canvas,
  o: { title: string; command: readonly string[] },
): string {
  const w = canvas.window;
  const MARK = { prompt: '>', tool: '⏺', working: '✻', answer: '⏺' } as const;
  const line = (l: TermLine) => `<p class="${l.kind}"><i>${MARK[l.kind]}</i><span>${escape(l.text)}</span></p>`;
  return page(
    look,
    `.term{position:absolute;left:${w.x + Math.round(w.width * 0.27)}px;width:${Math.round(w.width * 0.71)}px;
top:${w.y + Math.round(w.height * 0.57)}px;height:${Math.round(w.height * 0.39)}px;border-radius:${RADIUS.label};overflow:hidden;
background:var(--toast);color:var(--toast-ink);box-shadow:${WINDOW_SHADOW};display:flex;flex-direction:column}
.bar{flex:none;height:40px;display:flex;align-items:center;justify-content:center;position:relative;
background:color-mix(in srgb,var(--toast-ink) 10%,var(--toast));font:${TYPE.windowTitle};color:color-mix(in srgb,var(--toast-ink) 70%,transparent)}
.lights{position:absolute;left:16px;display:flex;gap:9px}
.lights b{width:13px;height:13px;border-radius:50%;background:color-mix(in srgb,var(--toast-ink) 30%,transparent)}
.cmd{flex:none;padding:14px 24px 0;display:flex;flex-direction:column;gap:6px;font:${TYPE.terminalCommand};color:color-mix(in srgb,var(--toast-ink) 45%,transparent)}
.body{flex:1;display:flex;flex-direction:column;justify-content:flex-end;gap:14px;padding:16px 24px 24px;overflow:hidden}
p{margin:0;display:flex;gap:14px;font:${TYPE.terminal}}
i{font-style:normal;flex:none}
.prompt{color:var(--toast-ink)}
.tool,.working{color:color-mix(in srgb,var(--toast-ink) 62%,transparent)}
.tool i{color:var(--sync-ok)}
.working{font-style:italic}
.answer{color:var(--toast-ink)}`,
    `<div class="term"><div class="bar"><div class="lights"><b></b><b></b><b></b></div>${escape(o.title)}</div><div class="cmd">${o.command.map((c) => `<span>${escape(c)}</span>`).join('')}</div><div class="body">${lines.map(line).join('')}</div></div>
<script>document.fonts.ready.then(() => {
  // whole lines only: the oldest go while the session overflows (a line cut in half read as a glitch)
  const body = document.querySelector('.body');
  while (body.firstElementChild && body.firstElementChild.getBoundingClientRect().top < body.getBoundingClientRect().top + 16)
    body.firstElementChild.remove();
});</script>`,
  );
}

/** The end card: the icon and the name, a line under it, the site (the largest text) and the call to action. */
export function endCardHtml(
  look: Look,
  o: { name: string; line: string; site: string | null; action: string; iconSrc: string },
): string {
  return page(
    look,
    `body{background:${CANVAS_BG};color:var(--ink);display:flex;flex-direction:column;align-items:center;justify-content:center}
.brand{display:flex;align-items:center;gap:24px;margin-bottom:18px}
img{width:96px;height:96px}
h1{font:${TYPE.brand};margin:0}
.line{font:${TYPE.line};color:var(--mute);margin:0 0 56px;text-align:center}
.site{font:${TYPE.site};margin:0 0 30px;color:var(--red)}
.act{font:${TYPE.action};margin:0}`,
    `<div class="brand"><img src="${o.iconSrc}" alt=""><h1>${escape(o.name)}</h1></div>
<p class="line">${o.line.split('\n').map(escape).join('<br>')}</p>${o.site === null ? '' : `<p class="site">${escape(o.site)}</p>`}
<p class="act">${escape(o.action)}</p>`,
  );
}
