// Which property the `P` key sets ([CMD-07], [PROP-23], ADR 108): the one a synced setting names by
// id (`P_PROPERTY_SETTING`, `settings.ts`); never set, the live property keyed `priority`, worked out
// when read, so nothing is written at start-up (R-45); with none, `P` isn't offered.
import { findProperty, findPropertyByKey, type PropertyDef } from './query';
import { UNBOUND, type PBinding } from './settings';

/** The default's key: the one place the app names a property by its key (signature `literal-property-key`). */
const DEFAULT_P_KEY = 'priority';

/** The properties as loaded, with `P`'s binding: what decides which property `P` sets. */
export interface LoadedProperties {
  readonly properties: readonly PropertyDef[];
  readonly pBinding: PBinding;
}

/** Before the schema has loaded: no properties, `P` never set. */
export const NOTHING_LOADED: LoadedProperties = { properties: [], pBinding: undefined };

/**
 * The property `P` sets among the live properties, or none (then `P` isn't offered): the bound one by
 * id (gone when it is deleted), none when unbound, and never set, the one keyed `priority`.
 */
export function propertyForP({ properties, pBinding }: LoadedProperties): PropertyDef | undefined {
  if (pBinding === undefined) return findPropertyByKey({ properties }, DEFAULT_P_KEY, { flagged: false });
  return pBinding === UNBOUND ? undefined : findProperty({ properties }, pBinding, { flagged: false, hidden: false });
}
