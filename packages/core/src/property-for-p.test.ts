import { asPropKey } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { propertyForP } from './property-for-p';
import { UNBOUND } from './settings';
import { fixtureDefs } from './testing';

const energy = () => fixtureDefs().find((p) => p.key === 'energy')!;

describe('[CMD-07] [PROP-23] which property P sets (ADR 108)', () => {
  it('[CMD-07] never set, the live property keyed priority', () => {
    expect(propertyForP({ properties: fixtureDefs(), pBinding: undefined })?.key).toBe('priority');
  });

  it('[CMD-07] never set, none when no live property has that key (a new install, or the key renamed or deleted)', () => {
    expect(propertyForP({ properties: [], pBinding: undefined })).toBeUndefined();
    const renamed = fixtureDefs().map((p) => (p.key === 'priority' ? { ...p, key: asPropKey('urgency') } : p));
    expect(propertyForP({ properties: renamed, pBinding: undefined })).toBeUndefined();
  });

  it('[PROP-23] bound, the property with that id, whatever its key', () => {
    expect(propertyForP({ properties: fixtureDefs(), pBinding: energy().id })?.key).toBe('energy');
    const renamed = fixtureDefs().map((p) => (p.key === 'energy' ? { ...p, key: asPropKey('oomph') } : p));
    expect(propertyForP({ properties: renamed, pBinding: energy().id })?.key).toBe('oomph');
  });

  it('[PROP-23] unbound, none, though a property keyed priority is there', () => {
    expect(propertyForP({ properties: fixtureDefs(), pBinding: UNBOUND })).toBeUndefined();
  });

  it('[PROP-23] bound to a property since deleted, none: no fallback to priority', () => {
    const without = fixtureDefs().filter((p) => p.key !== 'energy');
    expect(propertyForP({ properties: without, pBinding: energy().id })).toBeUndefined();
  });
});
