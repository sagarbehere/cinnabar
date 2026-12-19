// ADR 250 decisions 3, 13 and 23: what the agent's read tools over the account's settings and catalogues read
// (`get_context`, `list_views`, `list_properties`; `list_tags` and `list_trash` are `tagUsage`'s and `listTrash`'s), as
// values. `apps/agent` lays them out; every value here is decided once, as the app decides it.
import type { AgentUpdate } from './update-notice';
import type { IsoDate } from '@cinnabar/filter';
import { localDayTime, type TimeFormat } from '../clock';
import type { CoreContext } from '../context';
import { FLAGGED_KEY_TEXT, type Schema } from '../query';
import type { Weekday } from '../repeat-rule';
import { HOME_ZONE_NEEDED_TEXT, timeFormat, weekStart, workdays } from '../settings';
import { settingsLayout } from '../sidebar-order';
import { viewFieldsAsRead, type ViewFieldsAsRead } from '../view-as-read';
import { belowChoice, countByDefault, countChoice, viewCounts, type BelowChoice, type ViewCount } from '../view-counts';
import { loadSidebarGroups, loadViews, viewProblems, type CountChoice } from '../views';
import { byteLimit, ceilingUsed } from './ceiling';
import { accountIsNewer } from './gate';
import { PRESET_NAMES, readPreset, type AgentTool, type AgentToolName } from './presets';

/** [AGENT-15] The tools that answer without a home time zone: they read no task, no date and no count. */
export const ZONE_FREE_TOOLS: ReadonlySet<AgentToolName> = new Set<AgentToolName>([
  'get_context',
  'list_properties',
  'list_tags',
]);

/** [AGENT-15] Why `tool` can't answer while the account has no home time zone (`zone` null), or null when it can. */
export const homeZoneRefusal = (tool: AgentTool, zone: string | null): string | null =>
  zone === null && !ZONE_FREE_TOOLS.has(tool.name) ? HOME_ZONE_NEEDED_TEXT : null;

/** [AGENT-36] The replica's sync as `get_context` tells it (`agentSync`): up to date now, and the app's words for it. */
export interface AgentSync {
  upToDate: boolean;
  /** "Synced. Up to date since …", "Can’t reach the relay since …", each time an instant. */
  words: string;
}

/** [AGENT-03] `get_context`'s token: the one the call came with. */
export interface ContextToken {
  id: string;
  name: string;
  /** As stored: a preset this version can't read is named as none. */
  preset: unknown;
  ceiling: number;
}

/** [AGENT-03] What `get_context` answers. */
export interface AgentContext {
  /** [AGENT-15] Today and now in the home time zone; null while the account has none. */
  today: IsoDate | null;
  time: string | null;
  zone: string | null;
  now: string;
  /** [DATA-27] 1 = Monday … 7 = Sunday. */
  weekStart: number;
  /** [DATA-62] Monday first. */
  workdays: readonly Weekday[];
  timeFormat: TimeFormat;
  token: {
    name: string;
    /** [AGENT-29] Its preset as the person names it; null for one this version can't read (it allows nothing). */
    preset: string | null;
    ceiling: number;
    /** [AGENT-30] The tasks it may still change this hour: its ceiling less what its steps changed, never below 0. */
    ceilingLeft: number;
    /** [AGENT-45] The bytes its steps may still add this hour: its byte limit less what they added, never below 0. */
    bytesLeft: number;
  };
  sync: AgentSync;
  /** [AGENT-21] Whether the account holds data from a newer version, which every write refuses. */
  newerData: boolean;
  /** [AGENT-46] A newer agent the daily check found; null when none is (or the check is off, or never answered). */
  update: AgentUpdate | null;
}

/** [AGENT-30] [AGENT-45] What `token` has left in the rolling hour of its ceiling and its byte limit, never below 0. */
async function ceilingLeft(
  ctx: CoreContext,
  token: Pick<ContextToken, 'id' | 'ceiling'>,
): Promise<{ ceilingLeft: number; bytesLeft: number }> {
  const used = await ceilingUsed(ctx, token.id);
  return {
    ceilingLeft: Math.max(0, token.ceiling - used.tasks),
    bytesLeft: Math.max(0, byteLimit(token.ceiling) - used.bytes),
  };
}

/**
 * [AGENT-03] `get_context`: today and now in `zone`, the home time zone (none while the account has none, [AGENT-15]);
 * the week's settings; the token's name, preset and ceiling; the replica's sync; whether the account is newer; a newer agent.
 */
export async function agentContext(
  ctx: CoreContext,
  o: { token: ContextToken; zone: string | null; sync: AgentSync; update: AgentUpdate | null },
): Promise<AgentContext> {
  const now = ctx.clock.now();
  const [today, time] = o.zone === null ? [null, null] : localDayTime(now, o.zone);
  const preset = readPreset(o.token.preset);
  return {
    today,
    time,
    zone: o.zone,
    now,
    weekStart: await weekStart(ctx),
    workdays: await workdays(ctx),
    timeFormat: await timeFormat(ctx),
    token: {
      name: o.token.name,
      preset: preset ? PRESET_NAMES[preset] : null,
      ceiling: o.token.ceiling,
      ...(await ceilingLeft(ctx, o.token)),
    },
    sync: o.sync,
    newerData: (await accountIsNewer(ctx)).length > 0,
    update: o.update,
  };
}

/** [AGENT-03] [AGENT-13] A view as `list_views` lists it. */
export interface ViewAsListed {
  id: string;
  builtin: boolean;
  /** [DATA-66] The sidebar group it is in (its id and name), or null: a built-in view, or one in Saved views. */
  group: { id: string; name: string } | null;
  /** [AGENT-23] Its editable fields as read, the filter as text: what an edit names as expected. */
  fields: ViewFieldsAsRead;
  /** [VIEW-21] What the sidebar counts for it. */
  count: CountChoice;
  /** [VIEW-22] [AGENT-48] What a parent task's chip shows in it. */
  below: BelowChoice;
  /** [UI-04] Both counts; null when its list can't be read ([PROP-18]). */
  counts: ViewCount | null;
  /** Why it needs repair, each in the app's words; empty when it doesn't. */
  problems: string[];
}

/** [AGENT-03] [AGENT-40] Each view's sidebar group as Settings → Views lays it out; none for Saved views or a built-in view. */
function sectionsOf(layout: ReturnType<typeof settingsLayout>): Map<string, { id: string; name: string }> {
  const groupOf = new Map<string, { id: string; name: string }>();
  for (const { group, name, views: inSection } of layout.sections)
    if (group !== null) for (const v of inSection) groupOf.set(v.id, { id: group, name });
  return groupOf;
}

/** [AGENT-40] A view's section as `list_views` gives it: its group's id, or null. */
export async function viewSection(ctx: CoreContext, id: string): Promise<string | null> {
  const layout = settingsLayout(await loadViews(ctx), await loadSidebarGroups(ctx));
  return sectionsOf(layout).get(id)?.id ?? null;
}

/**
 * [AGENT-03] `list_views`: every view, in Settings → Views' order (the built-in views, then each sidebar group's, then
 * Saved views), each with its fields as read, its count choice and counts, and why it needs repair.
 */
export async function viewsAsListed(ctx: CoreContext, schema: Schema): Promise<ViewAsListed[]> {
  const views = await loadViews(ctx);
  const groups = await loadSidebarGroups(ctx);
  const counts = await viewCounts(ctx, schema, views);
  const layout = settingsLayout(views, groups);
  const groupOf = sectionsOf(layout);
  return layout.inOrder.map((v) => ({
    id: v.id,
    builtin: v.is_builtin,
    group: groupOf.get(v.id) ?? null,
    fields: viewFieldsAsRead(v, schema),
    count: countChoice(v.layout_opts, countByDefault(ctx, v)),
    below: belowChoice(v.layout_opts),
    counts: counts[v.id] ?? null,
    problems: viewProblems(schema, v),
  }));
}

/** [AGENT-03] A property as `list_properties` lists it. */
export interface PropertyAsListed {
  id: string;
  key: string;
  label: string;
  type: string;
  /** A select's options, by id and label, in their order; none for another type. */
  options: { id: string; label: string }[];
  /** [PROP-17] Whether subtasks inherit it. */
  inherited: boolean;
  /** Why it can't be used as it is, in Settings → Properties' words (its options can't be read, its key needs a new name); empty when it can. */
  problems: string[];
}

/**
 * [AGENT-03] `list_properties`: the properties filters and tasks see, in their order, then those whose key needs a rename
 * (Settings → Properties shows them), each with its problems.
 */
export function propertiesAsListed(schema: Schema): PropertyAsListed[] {
  const listed = (p: Schema['properties'][number], keyProblem?: string): PropertyAsListed => ({
    id: p.id,
    key: p.key,
    label: p.name,
    type: p.type,
    options: p.options.map((o) => ({ id: o.id, label: o.label })),
    inherited: p.inherited,
    problems: [
      ...(p.unreadable === undefined ? [] : [p.unreadable]),
      ...(keyProblem === undefined ? [] : [FLAGGED_KEY_TEXT, keyProblem]),
    ],
  });
  return [...schema.properties.map((p) => listed(p)), ...schema.flagged.map((p) => listed(p, p.problem))];
}
