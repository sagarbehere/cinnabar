import { describe, expect, it } from 'vitest';
import { propertyForP } from './property-for-p';
import { fixtureDefs } from './testing';

describe('[CMD-07] which property P sets (ADR 108)', () => {
  it('[CMD-07] never set, the live property keyed priority', () => {
    expect(propertyForP(fixtureDefs())?.key).toBe('priority');
  });

  it('[CMD-07] none when no live property has that key (a new install, or the key renamed or deleted)', () => {
    expect(propertyForP([])).toBeUndefined();
    expect(propertyForP(fixtureDefs().map((p) => (p.key === 'priority' ? { ...p, key: 'urgency' } : p)))).toBeUndefined();
  });
});
