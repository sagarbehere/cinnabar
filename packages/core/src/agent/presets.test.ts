// [AGENT-03] [AGENT-29] The agent's tools and the presets that allow them (ADR 250 decisions 3 and 6).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_DISPLAY_NAME } from '../app-info';
import { AGENT_TOOLS, PRESET_NAMES, PRESETS, presetRefusal, readPreset, toolsOf, type Preset } from './presets';

const tool = (name: string) => AGENT_TOOLS.find((t) => t.name === name)!;

/** The spec's tool table (docs/spec/agent-api.md): each tool named in a row's first cell, with the row's preset. */
function specTable(): Map<string, string> {
  const spec = readFileSync(new URL('../../../../docs/spec/agent-api.md', import.meta.url), 'utf8');
  const out = new Map<string, string>();
  for (const line of spec.split('\n')) {
    const cells = line.split('|').map((c) => c.trim());
    if (cells.length < 5 || !cells[1]?.startsWith('`')) continue;
    for (const [, name] of cells[1].matchAll(/`([a-z_]+)`/g)) out.set(name as string, cells[3] as string);
  }
  return out;
}

describe('[AGENT-29] presets', () => {
  it('[AGENT-03] the 24 tools, each in exactly one preset, as the spec’s table lists them', () => {
    expect(AGENT_TOOLS).toHaveLength(24);
    expect(new Set(AGENT_TOOLS.map((t) => t.name)).size).toBe(24);
    expect(new Map(AGENT_TOOLS.map((t) => [t.name, PRESET_NAMES[t.preset]]))).toEqual(specTable());
  });

  it('[AGENT-29] each preset allows its own tools and those of every preset before it', () => {
    const names = (p: Preset) => toolsOf(p).map((t) => t.name);
    expect(names('look')).toEqual([
      'get_context',
      'list_views',
      'run_view',
      'query',
      'get_task',
      'list_properties',
      'list_tags',
      'list_trash',
    ]);
    expect(names('capture')).toEqual([...names('look'), 'create_task', 'undo']);
    expect(names('assistant')).toEqual(expect.arrayContaining([...names('capture'), 'update_task', 'restore_task']));
    expect(names('organiser')).toHaveLength(24);
    for (const [i, p] of PRESETS.entries())
      expect(toolsOf(p).length).toBeGreaterThan(i ? toolsOf(PRESETS[i - 1]!).length : 0);
  });

  it('[AGENT-29] a call outside the preset is refused naming the preset it needs; one inside is not', () => {
    expect(presetRefusal('look', tool('get_task'))).toBeNull();
    expect(presetRefusal('look', tool('update_task'))).toBe(
      'This token’s preset, Look, doesn’t include update_task: it needs Assistant.',
    );
    expect(presetRefusal('capture', tool('rename_tag'))).toBe(
      'This token’s preset, Capture, doesn’t include rename_tag: it needs Organiser.',
    );
    expect(presetRefusal('organiser', tool('update_property'))).toBeNull();
  });

  it('[AGENT-29] a preset this version can’t read, stored by a newer one or edited by hand, allows nothing', () => {
    for (const stored of ['curator', 'Look', null, 3]) {
      expect(readPreset(stored)).toBeNull();
      expect(presetRefusal(stored, tool('get_context'))).toBe(
        `This token’s preset can’t be read by this version of ${APP_DISPLAY_NAME}, so it allows no tool.`,
      );
    }
  });

  it('[AGENT-03] undo writes but is no step: never kept for undo, never counted toward the ceiling', () => {
    expect(tool('undo').step).toBe(false);
    expect(AGENT_TOOLS.filter((t) => t.step).map((t) => t.preset)).not.toContain('look');
  });
});
