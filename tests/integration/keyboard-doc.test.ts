import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateKeyboard } from '../../scripts/docs-gen/keyboard';
import { REPO_ROOT } from '../../scripts/lib/paths';

describe('the generated keymap (R-170: out of core, which imports no script)', () => {
  it('[CMD-05] docs/generated/keyboard.md matches the registry', () => {
    const committed = readFileSync(join(REPO_ROOT, 'docs/generated/keyboard.md'), 'utf8');
    expect(committed).toContain(generateKeyboard());
  });
});
