// [UI-69] [UI-55] A double tap is a double-click on a touch screen. iOS's web view (the native app's WKWebView) reports a
// double tap as a `dblclick` only when the page itself has a `dblclick` listener: a row's own listener isn't enough, and
// the second tap then arrives as a plain click (the owner's iPad, 2026-11-18: a passive or a blocking `touchend`
// listener and `touch-action: manipulation` changed nothing; a do-nothing `dblclick` listener on the document made
// every double tap a `click detail=2` and a `dblclick`). Safari, the home-screen app, sends it without one. iOS
// recognises the double tap itself: this only lets the page hear it.

/** Gives the page the `dblclick` listener iOS's web view looks for, as tested: on the document, capturing, doing nothing. */
export function hearDoubleTaps(doc: Pick<Document, 'addEventListener'>): void {
  doc.addEventListener('dblclick', () => undefined, true);
}
