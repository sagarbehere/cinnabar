import { describe, expect, it } from 'vitest';
import { shareTyped, typedIn } from './typed';

describe('text typed in a field that saves at its end (ADR 175)', () => {
  it('[UI-90] read while its field is open; empty once it stops; a stop of an earlier field leaves a later one', () => {
    let text = 'Buy mi';
    const stop = shareTyped('entry', () => text);
    text = 'Buy milk';
    expect(typedIn('entry')).toBe('Buy milk');
    expect(typedIn('rename')).toBe('');
    const later = shareTyped('entry', () => 'Call mum'); // the sheet's field after the row's
    stop();
    expect(typedIn('entry')).toBe('Call mum');
    later();
    expect(typedIn('entry')).toBe('');
  });
});
