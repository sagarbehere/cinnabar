/** What `keepInView` reads and does: the row, if drawn; the box it is shown in; a scroll to it by its place; the next frame. */
export interface InViewHost {
  row: () => Element | null;
  box: () => DOMRect | undefined;
  scrollByPlace: () => void;
  nextFrame: (run: () => void) => void;
}

/**
 * [UI-25] ADR 187 point 4: keeps a row in view for `frames` frames. A virtual list scrolls to a row's place counting the
 * rows passed by their estimate, and each scroll draws and measures more of them (titles wrapped on the phone), moving it
 * down again: until it is drawn, the list scrolls to its place; once drawn, each frame that finds it out of the box brings
 * it in.
 */
export function keepInView(host: InViewHost, frames: number): void {
  const el = host.row();
  const box = host.box();
  const r = el?.getBoundingClientRect();
  if (!el) host.scrollByPlace();
  else if (!box || !r || r.top < box.top || r.bottom > box.bottom) el.scrollIntoView({ block: 'nearest' });
  if (frames > 1) host.nextFrame(() => keepInView(host, frames - 1));
}
