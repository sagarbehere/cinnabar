import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TASK_SCHEME } from '../../packages/core/src/task-address';

// [UI-124] ADR 250 decision 18: the scheme a task's address starts with is registered where the apps take it: the Mac's
// bundle (the deep-link plugin's `desktop.schemes`) and iOS's (its `mobile` entry, which the plugin's build writes into
// the committed Info.plist's CFBundleURLTypes), each the one core writes (`TASK_SCHEME`).
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('[UI-124] the scheme a task’s address opens the app by', () => {
  it('[UI-124] the Mac’s and iOS’s configuration and the iOS Info.plist each name core’s scheme, and no other', () => {
    const conf = JSON.parse(read('apps/app/src-tauri/tauri.conf.json')) as {
      plugins: { 'deep-link': { desktop: { schemes: string[] }; mobile: { scheme: string[]; appLink: boolean }[] } };
    };
    const link = conf.plugins['deep-link'];
    expect(link.desktop.schemes).toEqual([TASK_SCHEME]);
    expect(link.mobile).toEqual([{ scheme: [TASK_SCHEME], appLink: false }]); // a scheme, no universal link
    const plist = read('apps/app/src-tauri/gen/apple/cinnabar_iOS/Info.plist');
    // the key's array, its dicts up to the array's end at the plist's top level (one tab in)
    const types = /\n\t<key>CFBundleURLTypes<\/key>\n\t<array>\n([\s\S]*?)\n\t<\/array>\n/.exec(plist)?.[1] ?? '';
    const schemes = [...types.matchAll(/<key>CFBundleURLSchemes<\/key>\s*<array>([\s\S]*?)<\/array>/g)].flatMap((m) =>
      [...(m[1] ?? '').matchAll(/<string>([^<]*)<\/string>/g)].map((s) => s[1]),
    );
    expect(schemes).toEqual([TASK_SCHEME]);
    expect(types).toContain(`<string>$(PRODUCT_BUNDLE_IDENTIFIER).${TASK_SCHEME}</string>`); // the name the plugin gives it
  });
});
