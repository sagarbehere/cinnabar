import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateKeyboard } from '../../scripts/docs-gen/keyboard';

describe('the generated keymap (R-170: out of core, which imports no script)', () => {
  it('[CMD-05] docs/generated/keyboard.md matches the registry', () => {
    const committed = readFileSync(new URL('../../docs/generated/keyboard.md', import.meta.url), 'utf8');
    expect(committed).toContain(generateKeyboard());
  });
});
