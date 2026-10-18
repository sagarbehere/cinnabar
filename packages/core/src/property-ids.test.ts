import { describe, expect, it } from 'vitest';
import { propertyById } from './query';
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
