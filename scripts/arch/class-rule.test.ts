import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { REPO_ROOT } from '../lib/paths';

const configFile = join(REPO_ROOT, 'stylelint.arch.config.js');
const classWarnings = async (code: string) =>
  (
    (await stylelint.lint({ code, configFile, codeFilename: join(REPO_ROOT, 'packages/ui/src/components/Probe.css') }))
      .results[0]?.warnings ?? []
  ).filter((w) => w.rule === 'selector-class-pattern');

// A class is kebab-case (the standard config's rule, kept) and never starts like an ad's: ad blockers hide `ad-…` classes
// (the owner's Firefox hid Add a device's QR code, 2026-10-31). What the rule catches, and what it lets through (lesson 8).
describe('the class-name rule', () => {
  it('catches a class that starts like an ad’s, and one that isn’t kebab-case', async () => {
    for (const c of ['.ad-code', '.ads-list', '.ad', '.x .ad-note', '.fooBar', '.foo_bar'])
      expect((await classWarnings(`${c} { color: inherit; }`)).length, c).toBe(1);
  });
  it('lets through a kebab-case class that only contains the letters', async () => {
    for (const c of ['.add-device-code', '.address', '.pad-row', '.head', '.badge', '.ad1'])
      expect((await classWarnings(`${c} { color: inherit; }`)).length, c).toBe(0);
  });
});
