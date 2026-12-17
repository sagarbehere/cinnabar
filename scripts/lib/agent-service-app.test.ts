import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { testDir } from '../../tests/setup/test-dir';
import { DOWNLOAD_LAYOUT } from '../../apps/agent/src/install/layout';
import { buildServiceApp, launcherCcArgs, launcherUp, minimumMacos, serviceAppInfoPlist } from './agent-service-app';

const onMac = process.platform === 'darwin';

/** A plist as JSON, read by macOS's own `plutil`. */
const plistJson = (file: string): Record<string, unknown> =>
  JSON.parse(spawnSync('plutil', ['-convert', 'json', '-o', '-', file], { encoding: 'utf8' }).stdout) as Record<
    string,
    unknown
  >;

describe('[AGENT-43] the Mac’s service app', () => {
  it('[AGENT-43] sits in the Mac download’s program, its launcher three folders below it, and only there', () => {
    expect(DOWNLOAD_LAYOUT.serviceApp).toBe('Cinnabar Agent.app');
    expect(DOWNLOAD_LAYOUT.serviceLauncher).toBe('Cinnabar Agent.app/Contents/MacOS/cinnabar-agent-service');
    expect(DOWNLOAD_LAYOUT.macProgram).toEqual(['node', 'app', 'native', 'Cinnabar Agent.app']);
    expect(DOWNLOAD_LAYOUT.program).not.toContain('Cinnabar Agent.app'); // Linux's install copies no app
    expect(launcherUp()).toBe('../../..');
  });

  it('[AGENT-43] its Info.plist names it Cinnabar Agent under its own id, with no Dock icon, its launcher its executable', () => {
    const text = serviceAppInfoPlist('13.0');
    const wanted = {
      CFBundleName: 'Cinnabar Agent',
      CFBundleDisplayName: 'Cinnabar Agent',
      CFBundleIdentifier: 'com.codemastery.cinnabar.agent',
      CFBundleExecutable: 'cinnabar-agent-service',
      CFBundlePackageType: 'APPL',
      CFBundleIconFile: 'AppIcon',
      LSMinimumSystemVersion: '13.0',
      LSUIElement: true,
    };
    if (!onMac) {
      for (const [key, value] of Object.entries(wanted))
        expect(text).toContain(`<key>${key}</key>\n  ${value === true ? '<true/>' : `<string>${value}</string>`}`);
      return; // plutil is macOS's
    }
    const dir = testDir('service-plist');
    const file = join(dir, 'Info.plist');
    writeFileSync(file, text);
    expect(spawnSync('plutil', ['-lint', file], { encoding: 'utf8' }).status).toBe(0);
    expect(plistJson(file)).toMatchObject(wanted);
  });

  it('[AGENT-43] its launcher is compiled for the Mac app’s oldest macOS, every warning an error, told where Node and the agent sit', () => {
    expect(minimumMacos()).toBe('13.0');
    const args = launcherCcArgs('/o/launcher', 'arm64', '13.0');
    expect(args.slice(0, 7)).toEqual([
      '-arch',
      'arm64',
      '-mmacosx-version-min=13.0',
      '-O2',
      '-Wall',
      '-Wextra',
      '-Werror',
    ]);
    expect(args).toContain('-DLAUNCHER_UP="../../.."');
    expect(args).toContain('-DLAUNCHER_NODE="node/bin/node"');
    expect(args).toContain('-DLAUNCHER_AGENT="app/cinnabar-agent.mjs"');
    expect(args.at(-1)).toMatch(/apps\/agent\/mac-service\/launcher\.c$/);
  });

  it.skipIf(!onMac)(
    '[AGENT-43] built with cc, its launcher runs the program’s Node on the agent with its arguments, wherever it is started from',
    () => {
      const download = join(testDir('service-app'), 'program');
      buildServiceApp(download, 'arm64');
      expect(plistJson(join(download, DOWNLOAD_LAYOUT.serviceApp, 'Contents/Info.plist'))).toMatchObject({
        CFBundleName: 'Cinnabar Agent',
      });
      expect(existsSync(join(download, DOWNLOAD_LAYOUT.serviceApp, 'Contents/Resources/AppIcon.icns'))).toBe(true);
      // a stand-in for Node that says what it was given, one line each, and the agent's entry it is run on
      const node = join(download, DOWNLOAD_LAYOUT.node);
      mkdirSync(dirname(node), { recursive: true });
      writeFileSync(node, '#!/bin/sh\nprintf \'%s\\n\' "$0" "$@"\n', { mode: 0o755 });
      const agent = join(download, DOWNLOAD_LAYOUT.agent);
      mkdirSync(dirname(agent), { recursive: true });
      writeFileSync(agent, '');
      // started through a link elsewhere, as by another path: it finds the program from where it really is
      const linked = join(dirname(download), 'linked-launcher');
      symlinkSync(join(download, DOWNLOAD_LAYOUT.serviceLauncher), linked);
      const ran = spawnSync(linked, ['serve', '--dir', '/a folder/with "quotes"'], { encoding: 'utf8' });
      expect(ran.stderr).toBe('');
      expect(ran.status).toBe(0);
      expect(ran.stdout.split('\n')).toEqual([
        realpathSync(node),
        realpathSync(agent),
        'serve',
        '--dir',
        '/a folder/with "quotes"',
        '',
      ]);
      // without Node, it says why and fails, never running anything in its place
      rmSync(node);
      const failed = spawnSync(linked, ['serve'], { encoding: 'utf8' });
      expect(failed.status).not.toBe(0);
      expect(failed.stdout).toBe('');
      expect(failed.stderr).toMatch(/: no .*\/node\/bin\/node: No such file or directory\n$/);
    },
  );
});
