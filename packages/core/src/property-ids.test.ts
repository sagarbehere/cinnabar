import { describe, expect, it } from 'vitest';
import { findProperty, findPropertyByKey, propertyById } from './query';
import { addMockProperties, createTestCore } from './testing';

// B-01 (lesson 5): a property's id and its key are distinct types, so one can't be passed for the other.
describe('property ids and keys', () => {
  it('a key is not an id: passing one doesn’t compile, and finds nothing', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const schema = await t.schema();
    const p = schema.properties[0]!;
    expect(propertyById(schema, p.id)).toBe(p);
    // @ts-expect-error a key isn't an id
    expect(() => propertyById(schema, p.key)).toThrow('That property doesn’t exist.');
    // @ts-expect-error nor is a plain string
    expect(() => propertyById(schema, 'priority')).toThrow('That property doesn’t exist.');
  });
});

describe('the tolerant lookups (R-136)', () => {
  it('find a property by id from plain text, or by key; undefined, not an error, when it is gone', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const schema = await t.schema();
    const p = schema.properties[0]!;
    expect(findProperty(schema, String(p.id), { flagged: false, hidden: false })).toBe(p); // a cursor's or a pick's text, no cast
    expect(findPropertyByKey(schema, p.key, { flagged: false })).toBe(p);
    expect(findProperty(schema, 'gone', { flagged: true, hidden: true })).toBeUndefined();
    expect(findPropertyByKey(schema, 'gone', { flagged: true })).toBeUndefined();
    expect(findPropertyByKey({ properties: [p] }, p.key, { flagged: false })).toBe(p); // a list of them, as a row edit holds
  });
});
