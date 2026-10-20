# 099. The view editor's draft lives in one state module (R-11 d)

- Status: **accepted (by owner, 2026-10-13, in conversation)**: option D of the three-plus-one discussed (the draft in a state module the component binds to), chosen over A (the store asking a mounted component), B (a request the editor answers, which breaks ADR 053's order) and C (keeping the copies with a reason); amended by ADR 126 (Save of an existing view sends only what changed, `changedFields`)
- Date: 2026-10-13
- Refined while building (2026-10-13, R-11 d; nothing the owner decided changed): "What makes each rule true" now says the watch is keyed by the session and the draft's content, and names the end-to-end test.
- Amends: nothing visible; how [UI-20], [UI-41]'s editor and [UI-67] are wired.

## Context

R-11 (the architecture review) found three second copies of the view editor's state in the store, and R-11 (b2) a fourth:

- `state.editor.tab` is the tab the editor opens on, but reads like the open tab: the component keeps its own and the store's is never updated.
- `state.editor.dirty` mirrors the component's `dirty` through an emit, so a sidebar click can ask "Discard your changes?" ([UI-67]).
- "Save as view" from the quick filter (`quick.save`) opens an empty editor, then patches `state.editor.initial` and bumps `state.editor.key` to remount it.
- The live preview and the rule check are worked out from the draft the editor last sent, and only when it changes, so a change from another device leaves them wrong while the editor is open (R-11 b2's search).

The store must know whether the editor has changes at the turn of the sidebar click's job (ADR 053: a key pressed after the click acts on what the click opened). And `docs/architecture.md` §2 keeps in a component only state that belongs to it alone: the draft doesn't, since the sidebar's question, the preview and the refresh all need it.

## Decision

1. **The editor's editing state is one session object, made by `createViewEditor(initial, ctx, tab)`** in `packages/ui/src/logic/view-editor.ts` (ui/logic, because `ViewEditor.vue` lives in `packages/ui` and can't import the app). It holds the draft, the Builder's model and error, the Text tab's text and error, the rule rows and the open tab, and every edit is one of its functions. It works out, never stores: whether there are changes (`hasChanges`: the draft differs from what it opened with, or text, a Builder row or a rule doesn't read yet) and the draft as it would be saved (`validDraft`, null while something doesn't read).
2. **`ViewEditor.vue` binds to the session** and keeps only its own UI state (whether the SQL is shown, focus, the question's focus). It emits save, cancel and the question's answers; no `change`, no `dirty`.
3. **The store makes one session per opening** (`openViewEditor(viewId, { tab, draft, returnTo })`, which takes the draft to open with: "Save as view" passes its own) and reads it: `openFromSidebar` asks `hasChanges` inside its job; the preview and rule check follow `validDraft`, and the refresh reruns them while the editor is open (`reloadScreen()`, ADR 057). Nothing patches an open session or bumps its key.

## What makes each rule true

- Decision 1: `packages/ui/src/logic/view-editor.ts`, with unit tests (`view-editor.test.ts`, [UI-20], [UI-67]): no changes when opened, an edited name, text that doesn't read, a Builder row that doesn't read, a rule that doesn't read; switching tabs starts from the last valid filter; `validDraft` carries the rules once they read.
- Decision 2: `ViewEditor.vue` takes `session` in place of `initial` and `initialTab`; its emits are `save`, `cancel`, `stay` and `discard`.
- Decision 3: `openViewEditor`'s signature and `quick.save`; `openFromSidebar` reads `state.editor.session.hasChanges`; a `watch` on `validDraft` and `reloadScreen()` run `editorChange` (amended by ADR 159: the editor's own refresh step, `onRefresh`, runs it). The watch is keyed by the session and the draft's content, so a refreshed schema that changes nothing doesn't run them twice. Tests: `tests/e2e/leave-screen.spec.ts` ([UI-67]); `tests/e2e/view-editor.spec.ts` ("a change from another device while the editor is open updates its preview": a new view with no rules, since before this ADR a view with rules was refreshed by accident, its rule parsing reading the schema).

## Where this lives

`docs/architecture.md` §1 ("The view editor's draft"); R-11's Status line (`docs/reviews/2026-10-01-architecture-review.md`).
