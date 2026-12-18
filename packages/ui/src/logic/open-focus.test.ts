import { describe, expect, it } from 'vitest';
import { focusSheetInstead } from './open-focus';

describe('a dialog that opens with itself focused', () => {
  it('[UI-121] [UI-102] prevents the dialog’s own focus on opening and focuses the dialog instead', () => {
    const opening = new Event('focusScope.autoFocusOnMount', { cancelable: true });
    let focused = 0;
    focusSheetInstead(opening, { focus: () => void focused++ } as unknown as HTMLElement);
    expect([opening.defaultPrevented, focused]).toEqual([true, 1]);
  });
});
