// [UI-90] ADR 175 decision 1: the page's lifecycle, owned here alone. The app is hidden when the page's visibility goes
// to hidden (switched away from, locked, minimised, the app switcher: measured on the owner's iPhone, ADR 175), with
// `pagehide` as a second chance as the page goes; shown when it is visible again. Nothing else listens to these.

/** Who hears the page being hidden and shown (today's check, the new version's, the store). */
export interface PageLife {
  /** Whether the page is shown now. */
  shown: () => boolean;
  onShown: (listener: () => void) => void;
  onHidden: (listener: () => void) => void;
}

/** What the module reads of the page: its visibility, and the two events. */
export interface PageEvents {
  doc: Pick<Document, 'visibilityState' | 'addEventListener'>;
  win: Pick<Window, 'addEventListener'>;
}

export function createPageLife({ doc, win }: PageEvents): PageLife {
  const shown: (() => void)[] = [];
  const hidden: (() => void)[] = [];
  const hide = () => {
    for (const listener of hidden) listener();
  };
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'hidden') return hide();
    for (const listener of shown) listener();
  });
  win.addEventListener('pagehide', hide); // swiped closed: after a hidden already, so its listeners run twice and keep the same
  return {
    shown: () => doc.visibilityState === 'visible',
    onShown: (listener) => void shown.push(listener),
    onHidden: (listener) => void hidden.push(listener),
  };
}
