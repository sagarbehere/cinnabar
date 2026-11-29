# Videos

The standing rules for Cinnabar's videos (the quickstart, the "why" video, the cuts made from them), distilled from the
first quickstart's critique (2026-11-29). Reference, opened when making or reviewing a video. Each rule says how the
pipeline (`scripts/video/`) holds it; the pacing's numbers live in `scripts/video/pacing.ts` (a rendering detail, a
fade or a settling wait, beside the code that draws it), and a rule changes there and here
together.

## The process

1. **Storyboard:** the script table (beat, words, caption if different, on screen, label) in the video's script module
   (`scripts/video/scenes.ts` for the quickstart), under the rules below. `npm run verify:fast` checks its limits.
2. **Expert review of the script, before recording:** a fresh-context reviewer, `docs/reviews/video-review.md`, on the script
   alone. Fix, or say why not.
3. **Render:** `npx tsx scripts/video/<video>.ts --out <folder>`. It records, cuts to length, and prints each beat's timing.
   It records the development server in real time: save no source file and run nothing heavy meanwhile (a saved file
   that reloads the page makes the take refused; a style or component change applied in place isn't detected).
   *Exception to the fixed point "no sizes outside tokens.css":* the video's own drawings (`cards.ts`, `overlay.ts`)
   take their colours and fonts from the tokens, but their sizes, radii and shadows are the 1080p canvas's, which no
   app screen has; `cards.ts` gathers its type, corners and shadows (`TYPE`, `RADIUS`, its named shadows), `overlay.ts` keeps its pointer's and ring's beside their style (the owner, 2026-11-29).
4. **Expert review of the render:** the same brief, on the files (frames, timings, captions). Fix and render again.
5. **The owner watches** it, with sound. His notes go back to step 1 or 3.
6. **Commit** the pipeline's changes with the owner's yes; the videos themselves live outside the repo.

## Structure

- **Hook first:** 2.0 s of picture and the title before the first word, then what the app is and why you'd want it, in
  two or three short sentences with a visible label for each claim (chips, gathering on a tray of the page's colour across the window, so
  no text of the app shows beside or between them), then "here's how it works". Never open on
  a how-to.
- **Mouse first in a quickstart; the keyboard as its own chapter.** A first-time viewer learns by pointing and
  clicking: the chapters before the keyboard's show each action by mouse, with no key badges (a key typed there, Enter
  after a title, is said but not badged); the keyboard comes last, as a payoff, with its badges. Opening on "Press N"
  made the keyboard look like the only way (the owner, 2026-11-29). *(the script's `BADGES_FROM`, `badgesOf`.)*
- **One idea per beat.** Show cause and effect rather than list (a task typed for tomorrow says "→ Upcoming": that
  shows what views are for).
- **Chapters:** each concept opens with a chapter beat: 1.6 s with no voice, the zoom back out, and a label
  (`2 · Break it down`) over the window's top left, the number in the app's red, on a light veil over the app (so a
  word half covered by the label doesn't read as a fragment), its veil fading in once the zoom out has settled, never over
  zoomed text, and the label 0.3 s after it, never over unveiled text; both stay until the next beat's first word, so
  the label is fully shown at least about 1.2 s (`labelsOf`, `veilHtml`, `chapterHtml`). A chapter beat stays still: an action
  the viewer must notice (a selection) is said and done in a voiced beat.
- **The picture matches the sentence it plays under:** never describe what has already left the screen; an action
  removes or changes only what the voice names; a claim is true to the website ("everything from the keyboard", not
  "every action has a key"). Never claim that every action has a shortcut: about 50 commands have none; every command
  *is* in the palette, so "commands, views, and tasks are a few letters away" is true.
- **Follow a task where it goes:** a task that leaves the view (its "→ Upcoming" ring, [UI-17]) is held on camera
  while it counts down, and the pointer follows it to its view; a line never says where something "waits" while
  another view is on screen.
- **Words:** at most 12 a sentence, 2 sentences and 20 words a beat; no colon, semicolon or bracket in what is said
  (write two sentences). *(`words.ts`, `lineProblems`; tested over every version the cuts make.)*
- **No doubled denials.** Lists like "No sign-up. No tracking." read as stock copy: say the positive once ("Open it,
  and start. There's nothing to sign up for."). *(script.test.ts.)*
- **Call to action** at the end: one verb ("Try it now at cinnabar.app"); the cross-fade into the end card starts at its
  beat, so the last result holds whole; the end card held 3.0 s after the last word (`PACING.endHold`),
  the site on screen at least 5 s in all (judged in review). **No platform names** on the end card or in its words:
  they date the video ("free on all your devices"). *(script.test.ts.)*
- **Length: as long as it needs; at most 2:00 (2:15 tolerated, and slightly over it rather than lose a beat: 2:23)** for the quickstart (the owner, 2026-11-29; another video sets its own in its storyboard); never padded to reach it. Over 2:23 the
  script's cut order removes beats one by one, recording again each time; never faster pacing. The hook, the chapter
  beats and the end card are never cut. *(`LIMITS`, `fitToLimit`, the script's `CUTS`.)*
- **Words a minute over the whole video**, holds included: about 90–125; the render fails above 135. *(`lengthProblems`.)*
  The floor isn't enforced: silent typing, chapter beats and the end hold lower it by design. Padding is judged by
  looking for **beats with no change on screen**, which are cut or given something to show (the v2 review, 2026-11-29).

## Pacing

| Rule | Value | Held by |
|---|---|---|
| Voice and rate | `say -v "Tom (Enhanced)"` at his own rate (the owner, 2026-11-29: Tom over Ava (Premium), both heard at their own rate); a voice given `-r` sounds sped up ("Natural rate is much better"), so the pace comes from the pauses below, never from `-r`. Another voice for a version to compare: `--voice <name>` | `PACING.voice` |
| Unit of narration | one sentence = one clip = one caption cue | `timeline.ts` |
| Before a beat's voice / between sentences / after it | 0.5 s / 0.4 s / 1.0 s | `PACING`, `plannedLength` |
| Hold on a result | the beat's last change (an action, or a zoom settling) stays still ≥ 1.2 s before the next beat | `recordedLength`, `StageState.settles` |
| Say, then show, then hold | an action lands on its word (±0.1 s); typing starts after the sentence that introduces it | the script's acts |
| One motion at a time | zoom, then pointer, then action; never together | the acts (judged in review) |
| Typing | 8 characters a second for a task, 4 for a search; 70–300 ms between keys, longer after a space | `keyDelays` |
| Pointer | glides 0.6 s, arrives 0.3 s before a click; when only pointing, parked right of its target's text at mid-height, so it covers neither it nor the next row (`'after'`), just below it only for a lone target such as a toast's Undo (`'below'`); fades out after 2 s idle, or at once where a zoom would leave it at the edge (`restPointer`); never hovers over a list it would highlight (ring it instead); a sentence naming more than two things uses the ring, never the pointer, whose glides trail the words; no purposeless moves | `record.ts` (`Aim`), `overlay.ts` |
| Key badge | only from the keyboard's chapter on; on the press, 1.2 s (cut short by the next press), fades 0.15 s in and 0.2 s out, the Mac glyphs (`⌘K`, `⇧N`, `⏎ Enter`); in the caption band just right of where the widest caption ends, outside the window, covering nothing | `badgesOf`, `badgeHtml`, `keys.ts` |
| Toasts | none carried into the next chapter: the chapter beat fades the one on screen | `hideToast` |

## Framing

- **16:9, 1920×1080.** The app is a real macOS window (1280×800 CSS pixels, recorded at 2×): a title bar with the red,
  yellow and green buttons (in the app's own colours) and the app's name, rounded corners, a natural shadow; 88% of
  the canvas's height with its title bar, on a soft gradient of the app's own colours (its off-whites, a tint of its
  red and its blue). The band under it holds the captions and the key badges and never covers the app. *(`zoom.ts`
  `canvasFor`, `cards.ts` `matHtml`, `assembly.ts` `pictureArgs`.)*
- **A larger text size:** 20px titles (the default 17 plus 3, set with the palette's *Larger text*).
- **Zoom only where text is too small to read otherwise** (the owner, 2026-11-29: zooms distract): in the quickstart, the
  quick-entry line as it's typed, the countdown row, the palette. 1.4–1.8×, 0.6 s ease-in-out, back to 1.0× at each chapter
  beat; the area fills at least a third of the frame. The zoom is a transform of the app's page, so text stays sharp,
  never showing past its edges, and never further than the area fits with a margin; a zoom on the list stays inside
  the main column, so no sliver of the sidebar shows at the edge (`within`). *(`zoomOnto`, the stage's `zoom`.)*
  No zoom cuts a word or a chip at its edges: a side edge across one moves inward past it (or outward to take it whole
  when the area needs the room), a top or bottom edge slides to the gap beside a line (`clearOfText`), within limits:
  never below the zoom asked for's fit, never past 1.8× nor 1.15 times the scale asked for, never losing part of
  the area; text is measured as drawn (clipped, never text for screen readers alone). While zoomed,
  the window's edges also fade softly into the page's colour; a zoom with `spotlight` also fades back what is around its area (a details field, the palette). The tag
  suggestions are hidden while zoomed (they place themselves by the unzoomed page).
- **The hook is still:** the window whole under the title, the claims' chips gathering on their words; no push-in.
- **Highlights:** a red ring around what the voice names (a recognised part of quick entry, a details field); one ring
  glides from one to the next as they're named, rather than blinking, setting off 0.35 s before its word so it lands
  on it (`PACING.ringSec`); it frames a line's words, not an element that runs to the window's edge. A spotlight is cleared before what it frames
  shrinks (the palette narrowing to one match).

## Captions

- **Written, not spoken:** ⌘K, ⇧N, cinnabar.app, to-do. Each sentence is written once, as its caption, and what the
  voice says is derived (`⌘K` → "Command K", `cinnabar.app` → "cinnabar dot app", `to-do` → "too do", as Ava dropped
  the T of "to-do" and "to do"; the owner's pick, 2026-11-29, kept for Tom); a line may give its own wording for
  the voice only to add a pause, which is checked to say the same words. *(`words.ts` `spokenText`, `sayOf`.)*
- **One cue per sentence**, from 0.1 s before its clip to 0.4 s after it, or to the next cue; none in chapter beats.
  The pause after a sentence stretches until its caption can be read, so the next never cuts it short (`sentenceAt`).
  Lines break after punctuation, never after an article, conjunction or preposition, and before a relative clause
  ("that", "which", "who") rather than after its verb (`wrapCaption`).
  At most 2 lines of 42 characters, broken evenly; at most 17 characters a second, held longer when the next cue allows
  (a cue still too fast is printed). *(`cuesOf`, `wrapCaption`.)*
- **Style and place:** light text on a 75% dark rounded box, 32 px at 1080p, centred in the band under the window.
  Soft captions (VTT, and a track in the .mp4) for the website and YouTube; burned in for social.

## Audio

- **Voice:** Tom (Enhanced) (Ava (Premium) in v4 and v5's drafts), one setting (`PACING.voice`); for the launch, the owner reading the script, or a premium voice, keeping one
  clip per sentence. Its peaks limited at −6 dBFS, then levelled in two passes (measured, then linear) to −16 LUFS, the peak aimed at −2 dBTP so the AAC
  file lands under −1.5. *(`measureArgs`, `levelArgs`.)*
- **A person's reading** (`--reading <file>`): the script's lines (`lines.txt`, written with each render) read in one take,
  a pause of a second or more between them and none inside one, cut at the pauses into one clip a sentence
  (`splitReading`, `narrationClips`); more sentences heard than the script has is refused, a pause inside one isn't
  caught. The lines after the reading are spoken by the voice.
- **Music:** calm, no vocals, 85–100 BPM, licensed (its licence kept beside the video). Ducked 18 dB under the voice
  (0.15 s down, 0.4 s up), driven by the timeline's voice spans. *(`--music <file>`, `duckExpr`; none chosen yet.)*

## Versions

| Where | Cut |
|---|---|
| Website | the full cut, 16:9, soft captions, a poster of the quick-entry line; never autoplay with sound. A silent 15–20 s loop for the home page |
| YouTube | the full cut, chapters in the description from the chapter beats, the VTT uploaded, a custom thumbnail |
| Social | 30–40 s, 1:1 or 4:5, captions burned in, a text hook on the first frame |
| App Store previews | separate captures on the devices, to Apple's current specs, 15–30 s |
