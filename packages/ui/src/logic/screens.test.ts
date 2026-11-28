import { describe, expect, it } from 'vitest';
import { helpDepth, helpScreensUnder, helpScreenUnder, offeredHelpPages, shownHelpPage } from './screens';

describe('Help’s pages', () => {
  it('[UI-60] [UI-86] [UI-116] [UI-117] in order: the shortcuts where a keyboard may come, Diagnostics where the log is written, About last everywhere', () => {
    const keys = (o: { phone: boolean; diagnostics: boolean }) => offeredHelpPages(o).map(([k]) => k);
    expect(keys({ phone: false, diagnostics: false })).toEqual(['creating', 'syntax', 'keys', 'about']); // the Mac, a browser
    expect(keys({ phone: false, diagnostics: true })).toEqual(['creating', 'syntax', 'keys', 'diagnostics', 'about']); // the iPad
    expect(keys({ phone: true, diagnostics: true })).toEqual(['creating', 'syntax', 'diagnostics', 'about']); // the iPhone
    expect(offeredHelpPages({ phone: true, diagnostics: false }).at(-1)).toEqual(['about', 'About']);
  });

  it('[UI-60] [UI-86] the page shown: the one asked for while it is offered, else the first offered', () => {
    const phone = offeredHelpPages({ phone: true, diagnostics: false });
    const desktop = offeredHelpPages({ phone: false, diagnostics: false });
    expect([
      shownHelpPage('keys', phone),
      shownHelpPage('keys', desktop),
      shownHelpPage('diagnostics', desktop),
    ]).toEqual(['creating', 'keys', 'creating']);
  });
});

describe('Help’s screens on the phone', () => {
  it('[UI-87] its list of pages, then a page over it: Back from a page shows the list, and the list is the bottom', () => {
    expect([helpScreensUnder('pages'), helpScreensUnder('page')]).toEqual([0, 1]);
    expect([helpDepth('page', false), helpDepth('page', true)]).toEqual([1, 2]); // [UI-117] a page under About
    expect([helpScreenUnder('page'), helpScreenUnder('pages')]).toEqual(['pages', undefined]);
  });
});
