import { describe, expect, it } from 'vitest';
import { readSources, REPO_ROOT } from '../../scripts/lib/paths';
import { codeOf } from '../../scripts/lib/comments';
import { CONTAINER_ROLES, PRESSED_ROLES } from '../e2e/support/phone';

// [UI-32] The touch-target check judges the roles a finger presses (`tests/e2e/support/phone.ts`): a role a component
// uses that is on neither list could never fail it (lesson 8: the list is checked against the corpus).
const rolesIn = (text: string) => [...text.matchAll(/(?<![:\w-])role="([a-z]+)"/g)].map((m) => m[1]!);

describe('the roles the touch-target check knows', () => {
  it('[UI-32] every role a component uses is one a finger presses or one that holds or says something', () => {
    const used = new Set(
      readSources(REPO_ROOT, ['packages/ui/src/components/**/*.vue', 'apps/app/src/**/*.vue']).flatMap((f) =>
        rolesIn(codeOf(f.path, f.content)),
      ),
    );
    const known = new Set([...PRESSED_ROLES, ...CONTAINER_ROLES]);
    expect([...used].filter((r) => !known.has(r)).sort()).toEqual([]);
    expect(used.size).toBeGreaterThan(10); // the scan read the components
  });

  it('reads a role written in a template, and nothing else', () => {
    expect(rolesIn('<div role="tree"><span role="treeitem">')).toEqual(['tree', 'treeitem']);
    expect(rolesIn(':role="kind" roles="x"')).toEqual([]);
  });

  it('keeps the two lists apart', () => {
    expect(PRESSED_ROLES.filter((r) => CONTAINER_ROLES.includes(r))).toEqual([]);
  });
});
