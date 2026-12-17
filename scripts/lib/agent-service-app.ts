// [AGENT-42] [AGENT-43] ADR 259: the Mac download's service app, `Cinnabar Agent.app`, which launchd starts the service
// from so that macOS's notice and Login Items name it. Its executable is the launcher (`apps/agent/mac-service/
// launcher.c`, kept beside the install script the download also carries), compiled here with `cc` for the target, told
// where Node and the agent sit by the download's layout; its `Info.plist` names it, and the Mac app's icon is its icon.
// Signed and notarized with the download's SQLite (`agent-package.ts`).
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { AGENT_BUNDLE_ID, AGENT_DISPLAY_NAME, AGENT_VERSION } from '../../packages/core/src/app-info';
import { DOWNLOAD_LAYOUT } from '../../apps/agent/src/install/layout';
import { AGENT_DIR, REPO_ROOT } from './paths';
import { tauriMacosConfig } from './tauri-config';

/** The launcher's source, in the agent's folder. */
const LAUNCHER_SOURCE = join(REPO_ROOT, AGENT_DIR, 'mac-service/launcher.c');
/** The Mac app's icon, the one `npm run icons` makes: the service's app shows it. */
const SERVICE_ICON = join(REPO_ROOT, 'apps/app/src-tauri/icons/icon.icns');
/** The icon's name inside the app (`Contents/Resources/<it>.icns`), as `Info.plist` names it. */
const ICON_NAME = 'AppIcon';

/** The oldest macOS the service's app runs on: the Mac app's. */
export const minimumMacos = (): string => tauriMacosConfig().bundle.macOS.minimumSystemVersion;

/** The program folder, from the launcher's own folder: one `..` for each folder the app nests it in. */
export const launcherUp = (): string =>
  dirname(DOWNLOAD_LAYOUT.serviceLauncher)
    .split('/')
    .map(() => '..')
    .join('/');

/** A plist string's text, escaped as XML. */
const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * [AGENT-43] The app's `Info.plist`: named *Cinnabar Agent* under its own id, an agent with no Dock icon or menu bar
 * (`LSUIElement`), its executable the launcher.
 */
export function serviceAppInfoPlist(minimumSystemVersion: string): string {
  const entries: [string, string][] = [
    ['CFBundleDevelopmentRegion', 'en'],
    ['CFBundleDisplayName', AGENT_DISPLAY_NAME],
    ['CFBundleExecutable', basename(DOWNLOAD_LAYOUT.serviceLauncher)],
    ['CFBundleIconFile', ICON_NAME],
    ['CFBundleIdentifier', AGENT_BUNDLE_ID],
    ['CFBundleInfoDictionaryVersion', '6.0'],
    ['CFBundleName', AGENT_DISPLAY_NAME],
    ['CFBundlePackageType', 'APPL'],
    ['CFBundleShortVersionString', AGENT_VERSION],
    ['CFBundleVersion', AGENT_VERSION],
    ['LSMinimumSystemVersion', minimumSystemVersion],
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
${entries.map(([key, value]) => `  <key>${xml(key)}</key>\n  <string>${xml(value)}</string>`).join('\n')}
  <key>LSUIElement</key>
  <true/>
</dict>
</plist>
`;
}

/**
 * `cc`'s arguments to compile the launcher for `arch` into `out`: for the Mac app's oldest macOS, every warning an
 * error, and where the program's parts sit given as C strings (`JSON.stringify` of a plain path is one).
 */
export const launcherCcArgs = (out: string, arch: 'arm64', minimumSystemVersion: string): string[] => [
  '-arch',
  arch,
  `-mmacosx-version-min=${minimumSystemVersion}`,
  '-O2',
  '-Wall',
  '-Wextra',
  '-Werror',
  `-DLAUNCHER_UP=${JSON.stringify(launcherUp())}`,
  `-DLAUNCHER_NODE=${JSON.stringify(DOWNLOAD_LAYOUT.node)}`,
  `-DLAUNCHER_AGENT=${JSON.stringify(DOWNLOAD_LAYOUT.agent)}`,
  '-o',
  out,
  LAUNCHER_SOURCE,
];

/**
 * [AGENT-43] Builds the service's app into `download` (a Mac download's folder, as `DOWNLOAD_LAYOUT` names its parts):
 * its `Info.plist`, its icon, and the launcher compiled with `cc` (Xcode's command line tools). Only on a Mac.
 */
export function buildServiceApp(download: string, arch: 'arm64'): void {
  if (process.platform !== 'darwin') throw new Error(`${DOWNLOAD_LAYOUT.serviceApp} is built only on a Mac (cc).`);
  const app = join(download, DOWNLOAD_LAYOUT.serviceApp);
  const launcher = join(download, DOWNLOAD_LAYOUT.serviceLauncher);
  rmSync(app, { recursive: true, force: true });
  mkdirSync(dirname(launcher), { recursive: true });
  mkdirSync(join(app, 'Contents/Resources'), { recursive: true });
  const minimum = minimumMacos();
  writeFileSync(join(app, 'Contents/Info.plist'), serviceAppInfoPlist(minimum));
  copyFileSync(SERVICE_ICON, join(app, 'Contents/Resources', `${ICON_NAME}.icns`));
  execFileSync('cc', launcherCcArgs(launcher, arch, minimum), { stdio: 'inherit' });
}
