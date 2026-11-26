// The app's icon (the owner's choice, 2026-10-19: a tick in a circle, as the list draws an open and a done task),
// drawn from the theme's tokens so no colour is written twice. `npm run gen` writes the two SVGs; `npm run icons`
// turns them into the Mac app's and the iOS app's icons (`tauri icon`) and the web app's (ADR 147 decision 7).
import { readThemes, token } from '../../packages/ui/src/logic/tokens';

/** The Mac's rounded square on Apple's 1024 grid: 824 wide, 100 clear on each side. */
const MAC_PLATE = { at: 100, width: 824 };
/**
 * [UI-39] How much larger the full square draws the mark: the Mac's plate is 824 of the grid, a home screen's tile all
 * 1024 of it, so the same drawing would look a fifth smaller on an iPhone than in the Dock.
 */
export const SQUARE_MARK_SCALE = 1024 / MAC_PLATE.width;

/** The circle and the tick, in a 1024 square: the same drawing for both shapes. */
const mark = (red: string) => [
  `<circle cx="512" cy="512" r="250" fill="none" stroke="${red}" stroke-width="58"/>`,
  `<path d="M396 522 L478 604 L634 424" fill="none" stroke="${red}" stroke-width="58" stroke-linecap="round" stroke-linejoin="round"/>`,
];

const svg = (body: string[], viewBox = '0 0 1024 1024') =>
  [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">`, ...body.map((l) => `  ${l}`), '</svg>', ''].join(
    '\n',
  );

/**
 * The full square, no transparency: a home screen and a browser cut their own shape from it (an iPhone, Android,
 * Chrome's Install). Paper (`--bg`) behind cinnabar (`--red`).
 */
export function squareIcon(tokensCss: string): string {
  const { light } = readThemes(tokensCss);
  return svg([
    `<rect width="1024" height="1024" fill="${token(light, 'bg')}"/>`,
    `<g transform="translate(512 512) scale(${SQUARE_MARK_SCALE.toFixed(4)}) translate(-512 -512)">`,
    ...mark(token(light, 'red')).map((l) => `  ${l}`),
    '</g>',
  ]);
}

/**
 * The browser tab's favicon: the mark alone, no background, cropped to the circle's outer edge (radius 250 plus half the
 * stroke, and a little air) so it is legible at 16 pixels; the dark theme's red when the browser is dark.
 */
export function favicon(tokensCss: string): string {
  const { light, dark } = readThemes(tokensCss);
  return svg(
    [
      `<style>@media (prefers-color-scheme: dark) { * { stroke: ${token(dark, 'red')}; } }</style>`,
      ...mark(token(light, 'red')),
    ],
    '226 226 572 572',
  );
}

/** The Mac's shape: a rounded square on Apple's 1024 grid (`MAC_PLATE`), the rest transparent. */
export function macIcon(tokensCss: string): string {
  const { light } = readThemes(tokensCss);
  return svg([
    `<rect x="${MAC_PLATE.at}" y="${MAC_PLATE.at}" width="${MAC_PLATE.width}" height="${MAC_PLATE.width}" rx="185" fill="${token(light, 'bg')}"/>`,
    ...mark(token(light, 'red')),
  ]);
}
