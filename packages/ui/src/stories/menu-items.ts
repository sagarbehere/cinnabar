// Stories' menu items and keys, as the store builds them (`menuItemFor`, R-159): each command's title and key from the
// registry, on the Mac, so a story never writes a key or a label by hand.
import { createDefaultRegistry, NOTHING_LOADED, type BareCommandId } from '@cinnabar/core';
import { menuItemFor, type MenuItem } from '../logic/menu';

const registry = createDefaultRegistry();
const of = {
  titleOf: (id: string) => registry.titleOf(id, NOTHING_LOADED),
  keyOf: (id: string) => registry.keyOf(id, 'mac'),
};

/** The command's item; `label` where the menu words it its own way, as the store does. */
export const storyItem = (id: BareCommandId, o: { label?: string; separator?: boolean } = {}): MenuItem =>
  menuItemFor(id, of, o.label, o.separator);

/** A command's key as shown on the Mac, from the registry (`view.jump.1`'s, say). */
export const storyKey = (id: BareCommandId): string => registry.keyOf(id, 'mac') ?? '';
