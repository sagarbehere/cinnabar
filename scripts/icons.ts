/**
 * npm run icons   the Mac app's and the web app's icons, from apps/app/icon/*.svg (`npm run gen` writes those from the
 *                 theme's tokens, scripts/lib/app-icon.ts). Run after changing the icon or its colours; commit the PNGs.
 * - apps/app/src-tauri/icons/   `tauri icon` from app-icon-mac.svg (the desktop sizes the Tauri config names)
 * - apps/app/public/icons/      `tauri icon --png` from app-icon-square.svg (the manifest's and the Apple touch icon), and
 *                               the favicon's PNG from its SVG
 */
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './lib/paths';
import { FAVICON, WEB_ICON_SIZES } from './lib/web-manifest';

const tauri = (args: string[]) => execFileSync('npx', ['tauri', 'icon', ...args], { cwd: join(REPO_ROOT, 'apps/app'), stdio: 'inherit' });

tauri(['icon/app-icon-mac.svg', '--output', 'src-tauri/icons']);
// It makes Android's and iOS's too, and a size the Tauri config doesn't name: the app is built for the desktop only.
for (const extra of ['android', 'ios', '64x64.png']) rmSync(join(REPO_ROOT, `apps/app/src-tauri/icons/${extra}`), { recursive: true, force: true });
tauri(['icon/app-icon-square.svg', '--output', 'public/icons', '--png', WEB_ICON_SIZES.join(',')]);
// The PNG takes the light theme's red: `tauri icon` warns that it skips the SVG's dark-scheme style.
tauri([`public/${FAVICON.svg}`, '--output', 'public/icons', '--png', String(FAVICON.pngSize)]);
