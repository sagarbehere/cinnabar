# Independent review: the wrong-row click after a completed task leaves (ADR 242)

Reviewer: a fresh agent. I read ADR 241 and ADR 242, [CMD-33], all ten commits from 791d9b1 to 2856b7e, and the code at HEAD (2856b7e). I ran nothing and changed nothing. Where I say "I believe" I am reasoning about browser behaviour I haven't tested here.

---

## 1. The problem, restated

**The cause.** A browser decides which element a click hits at the moment it processes the click, not at the moment you decided to click. You aim, start the movement, and press. If the rows move during the last few hundred milliseconds of that, the click lands on whatever row is now under the pointer. People need about 200–300 ms to notice a change and stop a click they've already started, so any move that happens while you are reaching for a row can cost you a wrong click.

**Why Cinnabar is exposed.** The 2-second stay (ADR 192) creates the hazard. If a row disappears the instant you click it, you are still looking at that spot and you re-aim after the move. If it disappears 2 seconds later, you have usually moved on and are reaching for the next row. The delay puts the move right in the "reaching" phase. Things 3 has the same exposure with about 1 second.

**Every path that causes the same hazard** (anything that moves rows on screen when you didn't just act):
- A completed task's 2 seconds ending; a countdown ending ([UI-17], 5 s); a held repeating-task row going ([CMD-61]).
- Another device's change adds, removes or reorders a row, or a completion arrives by sync and leaves at once ([UI-46]).
- The minute's turn (a task leaves or enters a list that depends on the time) and the day's turn (a full refresh).
- **Height changes with no row added or removed:** another device's longer title wrapping, chips wrapping in a narrow or phone list, rows measured taller than the virtual list's estimate. The ADR lists the first as a known limit.
- **Things appearing above the list:** the update banner is "above everything, pushing it down" (`apps/app/src/App.vue:396-399`), and the view notice (`AppListScreen.vue:53`) appears when another device changes the task a view follows. Both shift every row. Neither is guarded, and the ADR doesn't mention them.
- **The keyboard version:** if another device removes the selected task, the selection jumps to the next row by itself, and an `X` pressed in that half second completes a task you hadn't selected. Rare, but it is the same hazard, and keys are deliberately not guarded.
- **Back-to-back moves (a cascade):** each task you tick has its own 2-second timer (`apps/app/src/state/linger.ts:57-70`). Ticking a run of tasks quickly therefore produces a move every half second or so, 2 seconds behind your clicks. This is the most common way to meet the problem, and section 3 argues it matters most.

---

## 2. The approaches considered, judged against your constraints

| Approach | No fiddly timing | Same on every device | Your own actions never swallowed | Verdict |
|---|---|---|---|---|
| ADR 241: hold departing rows while a mouse is over the list | Event-based for a mouse, but a finger needs a timer | **No**: a finger has no "over" | Yes | Rightly dropped. Leaving the phone unchanged without asking you was a process failure, not a design one. |
| Keep done rows until you leave the view (Things was wrongly said to do this; Mail's "Unread" filter does) | Yes | Yes | Yes | Removes the problem entirely and is the most timing-free. It changes the product: done tasks pile up in Today until you navigate away. You preferred the 2 s stay; that is a fair product call. |
| Remove at once with Undo (Todoist) | Yes | Yes | Yes | Also removes the problem: the move happens while you are still looking at the row you clicked. It gives up the "see the tick" moment that ADR 192 chose. Reasonable to reject. |
| Keep the 2 s and accept the wrong clicks | Yes | Yes | Yes | Not acceptable: it acts on the wrong task. |
| Widen the existing same-spot guard | Some | Yes | Yes | Too narrow: it only covered clicking the same spot again. |
| **ADR 242: ignore a click on a task aimed at the rows before a move you didn't cause** | **One time window (500 ms)** | Yes | Yes, by design | **Chosen.** |

**Was ADR 242 the right choice?** Within your constraints (keep the 2 s, one behaviour everywhere, nothing held on a timer), yes, broadly. Once the rows are allowed to move by themselves at a moment you don't control, some form of "ignore clicks just after a move" is the only device-neutral fix. Your idea of disabling clicks just before and during a slide was the right instinct, and "ignore, never redirect" (decision 4) is correct.

It is still a timing mechanism, though. The 500 ms window is a time window, and the refinements you asked for (judging by when the input happened and when the rows were painted) added more timing machinery. Every bug found later lived in that machinery (section 5). So the guard does not meet "no fiddly timing bits" in full. It can be made much less fiddly than it is now (section 6).

**Would I have chosen differently?** I would have chosen the same guard, but paired with one product change that was never on the table: **tasks ticked in a run leave together** (section 3, item A). That removes most moves, and the guard then only has to cover the one move at the end of a run. I would also have built the "when the rows were painted" part far more simply (section 6).

---

## 3. What was overlooked

### Other ways to fix or avoid it

**A. Tasks ticked in a run leave together (batched departures).** *Never considered; I'd rank it the highest-value change.* Today each tick has its own 2 s timer, so ticking five tasks about 0.6 s apart moves the list at 2.0, 2.6, 3.2, 3.8 and 4.4 s. Each move opens a 500+ ms window, so almost every click during the cascade is ignored. You click, nothing happens, you re-aim, the list moves again, and that click is ignored too. Before ADR 242 those clicks hit wrong tasks; now they silently do nothing. Neither is good. If each new tick restarts the 2 s for every task still showing its tick, nothing moves while you are working down the list, and everything leaves in one move when you pause. It uses the timer that already exists (no new timing), behaves the same on every device, and extends the spec's existing rule that "tasks completed together stay and leave together". It needs a [CMD-33] edit and your decision. It doesn't remove the guard's job (your original case is one slow tick followed by a reach), but it cuts the number of moves sharply.

**B. Keep the row under the pointer still.** When rows above the pointer leave, keep the rows at and below the pointer where they are and let the content above shift or scroll instead. Browsers do this natively ("scroll anchoring", `overflow-anchor`), and it was designed for exactly this "the page jumped and I clicked the wrong thing" problem. With Cinnabar's virtual list it would have to be done by hand: anchor on the row under the mouse, or on the phone the last tap. It involves no timing at all. The costs: a spacer is needed at the top of an unscrolled list, the rows above the pointer move instead (but you aren't aiming there), and it is real work in `TaskList.vue`. Worth knowing about; I would not build it now.

**C. Animate the collapse.** The rows jump: rows are placed with `transform: translate(...)` and I found no transition in `TaskList.vue` or `TaskRow.vue`. A short slide (about 200 ms, as Things does) doesn't stop a click already on its way, but it makes the move visible, so you abort more often and re-aim faster. It complements the guard; it doesn't replace it.

**D. A shorter stay.** About 0.8–1 s is long enough to see the tick and moves the collapse closer to the moment you are still looking at what you ticked. It reduces the hazard without removing it, and it is a product call that changes ADR 192.

**E. Show that a click was ignored.** Today an ignored click does nothing at all, and that reads as "the app is laggy". A faint flash on the row, or simply nothing, is your call. At minimum, count ignored clicks in Diagnostics, so you can see whether the guard fires a few times a week or dozens of times a day. Right now there is no way to know.

**F. Guard only when the row under the click actually changed.** At the move, note which task was at each screen position. At the click, ignore it only if a different task was at that spot before the move. This removes false alarms: clicks on rows above the change, changes off-screen or inside folded parents, a sync change at the bottom of a 300-task list. Right now any change anywhere in the list opens a list-wide window (`packages/ui/src/logic/rows-moved.ts:13-15`, `apps/app/src/state/loading.ts:178`). Medium effort. Do it only if the count from E shows false alarms are common.

### Ways you could still hit the hazard (bypasses)
- The **update banner** pushing the whole app down (`App.vue:396`), and the **view notice** above the list. Unguarded, and not in ADR 242's known limits.
- **Row height changes:** another device's longer title, chips wrapping. A known limit (decision 5).
- **Another device's change that arrives while your own command runs** is drawn as part of your command and opens no window. A known limit.
- **Keys after the selection moved by itself** (sync removed the selected task). Unguarded by design. Rare.
- **The row editor's wait:** a plain click on the selected task's title starts the rename timer (`packages/ui/src/logic/click-intent.ts:159`, `waitToEdit`). That happens before, and separately from, the guarded `select`. If your selected task slides under the pointer, the rename opens on it. You see that before typing, so it is harmless, as decision 5 says.
- **Drag start, the chevron, right-click and long-press menus** act on whatever slid under the pointer. All of them show what they act on before changing anything. Acceptable.

---

## 4. The implementation

Overall, the code does what ADR 242 says on the main paths: the checkbox, a row click, ⇧/⌘-clicks, a double-click, a phone tap, a phone swipe and the selection-mode tap. The guard is checked when the click is handled (`apps/app/src/controls.ts:30`, `apps/app/src/store-surface.ts:53-56`), not later in the job queue. That is right: a click handled before the move resolved its target on the old rows and passes. Moves the person didn't cause are marked at all four sources: `linger.ts:281`, `changes.ts:49-52`, and `loading.ts:365` for the minute and day turns. Your own command closes the window (`click-guard.ts:46`). A keyboard-activated button (`detail === 0`) is not guarded (`packages/ui/src/components/CommandButton.vue:41`), which is correct. The rows are keyed by task (`TaskList.vue:388-389`). So if a mouse press starts on one row and the release ends on a different one, the browser sends the click to their common parent and neither checkbox fires. That is another natural protection. I believe iOS WebKit also cancels a tap whose target changed between touch-down and lift.

Findings, most important first:

1. **Risk (medium): the job queue now waits for the screen to paint, on every device, for moves nobody asked for.** `unasked` awaits `paintedEnd` in its `finally` (`apps/app/src/state/click-guard.ts:38-41`), and that awaits two animation frames (`click-guard.ts:23`). The paint wait never gives up while the page reports itself visible (`packages/ui/src/logic/painted.ts:22-25`). Before this work, the desktop only waited for a paint after something you did (`apps/app/src/state/settings.ts:42`; the other waits are phone-only). Now a sync change or a timer can leave a job waiting for a frame while nobody is looking. If a window counts as "visible" but isn't drawing frames (I suspect a Mac whose display has slept while awake, perhaps some occluded-window cases; **not verified**), the "Show the changes" job hangs. Every later job, including your commands, then waits behind it, and the "working…" or hang notice (`BUSY_LONG_MS`, 30 s) may appear. The design also fails closed: the window is "open forever" (`paintedAt: Infinity`, `click-guard.ts:47`) until that paint arrives.

2. **Risk (medium-low): clicks are ignored for the whole rest of a slow job, not just until the moved rows are painted.** The window opens at the move and its end is set only after the *entire* job finishes plus two frames. For a sync change that is the repairs, the full refresh, reloading the rows, the modules' steps, and counting every view (`changes.ts:49-52`, `apps/app/src/state/loading.ts:358-362`). The moved rows have already been on screen since the first `await` after the move, because Vue redraws as soon as the job pauses. So on a large list or on the iPhone, clicks made well after you could see the new rows are thrown away. The ADR says "from the move to half a second after its paint", but the code does "from the move to half a second after the job ends". 5c671e0 moved the wait there for a defensible reason (not forcing an extra frame before the rows' data loads), but this is the side effect.

3. **Bug (minor): a swipe that started before the move is ignored, even though it acts on the right task.** The swipe records which row it is on at touch-down (`packages/ui/src/logic/row-press.ts:130`) and acts on that row (`row-press.ts:72`, `TaskList.vue:183`). It never re-reads what is under the finger. But the guard is fed the touch-down time, which is before the move, so `aimedBefore` returns true and the swipe is dropped (`controls.ts:30`). Since a swipe lasts 200–400 ms, any swipe in progress when a row leaves is lost: the row springs back and nothing happens. The ADR's own rule ("timed from the finger's touch") produces this. Review F1's reasoning that a late click was re-targeted on the moved rows is true of a click. It is not true of a swipe, whose target was fixed at touch-down. Fix: guard a swipe only if its touch-down was *handled* after the move began, for example by carrying a move counter. The same over-guarding is accepted and documented for the double-click narrowing wait.

4. **Design gap (medium, UX): the cascade.** See section 3, item A. The guard turns a run of quick ticks into a run of silently ignored clicks. No test covers several ticks in a row.

5. **Precision (low-medium): any change in the list opens a window for every row.** This includes rows inside folded parents (the outline contains them; `buildRows` hides them), rows off-screen, and rows above the change that never moved. A click there does nothing for half a second with no visible reason. See 3F.

6. **Bypass (low-medium): the update banner and view notice shift the list unguarded.** See section 3.

7. **Fragility, now handled but worth naming:** "open forever until painted" is what made 5c671e0's bug serious. A job that threw after moving rows left every row click ignored until the next move. 2856b7e's `finally` fixes that path. Any future path that opens a window outside `unasked` would bring it back. A simple cap in `aimedBefore`, for example at most 1.5 s after the move, would make it fail open. That is arithmetic, not a timer.

8. **Nit: the input clock.** The design relies on `event.timeStamp` and `performance.now()` sharing a clock. I believe they do in current WebKit, Chromium and Firefox. Whether WebKit stamps the hardware time or the time it processed the event, the design stays sensible either way. But it is **untested on a device**: the e2e test dispatches its own events (`tests/e2e/complete.spec.ts:126-139`), whose stamps are simply "now", so the "busy machine" claim is unit-tested with injected times only.

9. **Nit:** a selection-narrowing click made just before a move is ignored (documented, harmless). Keyboard activation is correctly unguarded. VoiceOver's activation may arrive with `detail` 1 or 0; either is fine.

**Test gaps:** no test that a visible-but-not-painting page doesn't stall the queue; no test of the window's length during a slow sync job; no test of a swipe that spans a move; no test of several ticks in a row; no check of the iPhone tap path on a real device; and nothing for the update banner. The unit tests that exist (`apps/app/src/state/click-guard.test.ts`, 9 cases) are good and each targets a real fix.

---

## 5. Why issues kept appearing

My honest reading: **mostly the design's shape, partly the process, a little the nature of the problem.**

- **The design.** The final shape is a small piece of asynchronous state: a window that opens in one place, is closed in another, and gets its end set after a promise resolves, coordinated across the job queue with a nesting counter. Each of your reasonable requests (only moves you didn't cause; judged by input and paint times on a busy machine) added a moving part. Every post-review fix was in that plumbing. 3ffccf4 fixed a promise left running, caught only by the full run's lint. 5c671e0, which fixed 3ffccf4, put the wait in the wrong order. 2856b7e, which fixed 5c671e0, dealt with a failure leaving the window open forever, and with nesting. That is the signature of a fix-the-fix chain: the paint-timed end was bolted on rather than designed. A callback on the next frame, set at the move, would have needed none of the promise, `finally` or depth handling (section 6).
- **One conceptual miss.** The first version assumed a click is aimed when it is processed. Review F1 corrected that, and then the correction was applied to the swipe too, where it doesn't hold (finding 3).
- **The process.** The project's own rule says to walk the cases before building a contract-type unit; this one was built first and walked by reviewers. The sweep missed the swipe in the first commit. The first commit also bundled an unrelated e2e fix (page-load retries), which made it harder to review. The reviews themselves worked: they caught real bugs, including a severe one. The problem is that they caught them one layer at a time.
- **The nature of the problem.** Timing and user-perception problems are genuinely slippery, and the ADR 241 detour (holding rows, which couldn't work for a finger) cost a full cycle.

**Is the remaining code trustworthy?** For the main path, where a completed row leaves and you click the moved row on a desktop or phone, yes. I traced it end to end and it is right. The open concerns are at the edges: the queue waiting for paint (1), over-long windows during slow jobs (2), dropped swipes (3) and the cascade (4). None acts on a wrong task. They all err towards ignoring a click, which is the safe direction. But (1) could cause a hang, and that is the one I would not leave.

---

## 6. Recommendation: keep the approach, adjust it

Keep ADR 242's rule. Adjust in this order:

1. **Simplify the paint end, and make it fail open** (fixes 1, 2 and 7). In `moved()`, record the move time and ask for the next frame with a plain callback, not a promise: two `requestAnimationFrame` calls whose callback sets `paintedAt` if that window is still current. Remove the paint wait from `unasked` (keep `unasked` as a plain "who caused it" marker with try/finally on the depth). Cap the window in `aimedBefore` at, for example, the move plus 1.5 s. The window then ends when the moved rows are first drawn, wherever that falls in the job. The queue never waits on the screen. A page that isn't drawing keeps the window open only until it draws again, which is also exactly right after the page is shown again. There are fewer moving parts and no new timers.
2. **Fix the swipe** (3): guard only a swipe whose touch-down was handled after the move began.
3. **Ask the owner about batched departures** (4 / 3A): "Should tasks ticked within 2 s of each other all leave together, 2 s after the last tick?" It is a [CMD-33] change and needs your yes. Of everything here, it would most improve the feel of quickly ticking off a list.
4. **Count ignored clicks in Diagnostics** (3E) before deciding on precision (3F) or feedback. Measure first, as your process asks.
5. **The update banner:** either make it not push the list (an overlay), or treat its appearance as a move. Add it, and the view notice, to ADR 242's known limits whichever you choose.

Not recommended: going back to holding rows under the pointer (ADR 241), redirecting clicks, or a larger rewrite.

---

## Verdict (summary)

- ADR 242 (ignore a click on a task within half a second after rows move by themselves) is a sound choice within your constraints. It meets "same on every device" and "your own actions are never swallowed", and its main path works as written.
- It doesn't fully meet "no fiddly timing": the problems found during the work all came from the "when were the rows painted" plumbing, built as a fix-the-fix chain.
- The one real risk left: a job triggered by sync or a timer now waits for the screen to draw a frame. If the screen isn't drawing (unverified: a sleeping display), the job queue can hang. Fix: set the end with a frame callback at the move, not in the queue, and cap the window.
- One minor bug: a swipe started just before a row leaves is dropped, even though it targets the right task.
- The biggest missed idea: ticks made in a quick run leave together. Today each tick leaves on its own timer, so quick ticking makes a cascade of moves, and the guard turns it into a string of ignored clicks.
- Unguarded bypasses remain: the update banner pushing the list down, and rows changing height. These are rare.
- Recommendation: keep the approach; simplify the paint end and make it fail open, fix the swipe, ask you about batched departures, and count ignored clicks before tuning further.
