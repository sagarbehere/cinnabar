import { describe, expect, it } from 'vitest';
import { hearDoubleTaps } from './double-tap';

describe('a double tap on a touch screen (the owner’s iPad, 2026-11-18)', () => {
  it('[UI-69] the page has the `dblclick` listener iOS’s web view needs to report a double tap as a double-click: on the document, capturing', () => {
    const added: [string, boolean][] = [];
    hearDoubleTaps({
      addEventListener: (type: string, _listener: unknown, capture?: unknown) => added.push([type, capture === true]),
    } as Pick<Document, 'addEventListener'>);
    expect(added).toEqual([['dblclick', true]]);
  });
});
