// Which property the `P` key sets ([CMD-07], Q18). Never set, it is the live property keyed
// `priority`, worked out when read, so nothing is written at start-up (R-45); with none, `P` isn't
// offered. Binding `P` to another property, by id through a synced setting, is ADR 108's.
import type { PropertyDef } from './query';

/** The default's key: the one place the app names a property by its key (signature `literal-property-key`). */
const DEFAULT_P_KEY = 'priority';

/** The property `P` sets among the live properties, or none (then `P` isn't offered). */
export const propertyForP = (properties: readonly PropertyDef[]): PropertyDef | undefined => properties.find((p) => p.key === DEFAULT_P_KEY);
