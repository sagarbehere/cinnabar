// The canonical sample dataset (`?seed=fixture`, the end-to-end tests, the executable examples in
// docs/spec/filters.md). It mirrors the Paper mocks (docs/design/). Today is Sunday 27 September 2026;
// the week starts Monday. Built through core's own Tx functions (ADR 050); names stay readable through
// `idOf`/`nameOf`.
import type { StorageAdapter } from '@cinnabar/storage/adapter';
import { agentLabel } from '../device';
import { createSeeder, type Seeded, type SeedTask } from './build';

export const FIXTURE_TASKS: readonly SeedTask[] = [
  { name: 'todo-app', title: 'Todo app' },
  {
    name: 'evolu-spike',
    title: 'Evolu spike',
    parent: 'todo-app',
    do: '2026-09-27',
    deadline: '2026-10-03',
    props: { priority: 'P1' },
  },
  {
    name: 'vue-wrapper',
    title: 'Vue composable wrapper',
    parent: 'evolu-spike',
    do: '2026-09-27',
    completedAt: '2026-09-26T16:00:00.000Z',
  },
  {
    name: 'raw-sql',
    title: 'Raw SQL WHERE through Kysely',
    parent: 'evolu-spike',
    do: '2026-09-27',
    tags: ['sync', 'spike'],
    props: { priority: 'P1', estimate: 60, energy: 'high', context: ['Laptop'] },
  },
  {
    name: 'ios-test',
    title: 'iOS persistence test',
    parent: 'evolu-spike',
    do: '2026-09-27',
    props: { estimate: 120 },
  },
  { name: 'force-quit', title: 'Force-quit and reopen', parent: 'ios-test', do: '2026-09-27', props: { estimate: 15 } },
  {
    name: 'storage-pressure',
    title: 'Simulate storage pressure',
    parent: 'ios-test',
    do: '2026-09-27',
    props: { estimate: 45 },
  },
  {
    name: 'relay',
    title: 'Relay on sync host with Access bypass',
    parent: 'evolu-spike',
    do: '2026-09-27',
    tags: ['vps'],
    props: { estimate: 60 },
  },
  {
    name: 'headless',
    title: 'Headless Node client on VPS',
    parent: 'evolu-spike',
    do: '2026-09-27',
    tags: ['vps'],
    props: { priority: 'P2', estimate: 120 },
  },
  { name: 'home', title: 'Home' },
  {
    name: 'electrician',
    title: 'Call electrician about the inverter',
    parent: 'home',
    do: '2026-09-27',
    tags: ['calls'],
    props: { estimate: 15, energy: 'high', context: ['Phone'] },
  },
  {
    name: 'car-insurance',
    title: 'Renew car insurance',
    parent: 'home',
    do: '2026-09-27',
    deadline: '2026-09-29',
    props: { priority: 'P1', urgent: true },
  },
  {
    name: 'water-purifier',
    title: 'Service the water purifier',
    parent: 'home',
    do: '2026-09-30',
    props: { priority: 'P2' },
  },
  { name: 'gym', title: 'Renew gym membership', parent: 'home', completedAt: '2026-09-20T08:00:00.000Z' },
  { name: 'finances', title: 'Finances' },
  {
    name: 'property-tax',
    title: 'Pay property tax',
    parent: 'finances',
    do: '2026-09-27',
    due: '2026-09-30',
    tags: ['admin'],
  },
  {
    name: 'invoice',
    title: 'Send invoice',
    parent: 'finances',
    do: '2026-09-24',
    props: { priority: 'P1', estimate: 30, context: ['Laptop'], urgent: true },
  },
  {
    name: 'receipts',
    title: 'File receipts',
    parent: 'finances',
    props: { waiting_on: 'Accountant', context: ['Laptop', 'Errand'] },
  },
  { name: 'printer-paper', title: 'Buy printer paper', inbox: true },
  { name: 'standing-desk', title: 'Look into standing desks', by: agentLabel('Hermes'), inbox: true },
  { name: 'learn-rust', title: 'Learn Rust properly', someday: true },
  { name: 'photo-library', title: 'Clean up photo library', tags: ['home'], props: { energy: 'low' } },
  {
    name: 'tax-return',
    title: 'Prepare tax return',
    do: '2026-10-05',
    deadline: '2026-10-15',
    tags: ['admin'],
    props: { priority: 'P3' },
  },
  {
    name: 'dentist',
    title: 'Book dentist',
    do: '2026-09-25',
    completedAt: '2026-09-25T11:00:00.000Z',
    by: agentLabel('Hermes'),
  },
  { name: 'old-idea', title: 'Old idea', deleted: true },
];

/** Writes the fixture into an empty database, through core (ADR 050). */
export async function seedFixture(storage: StorageAdapter): Promise<Seeded> {
  const seeder = createSeeder(storage, 'fixture');
  await seeder.properties();
  for (const t of FIXTURE_TASKS) await seeder.task(t);
  return seeder;
}
