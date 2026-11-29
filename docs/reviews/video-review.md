# Review of a video

Every video's script is reviewed before it is recorded, and its render before the owner watches it (`docs/video.md`,
"The process"). The reviewer is a fresh-context subagent, never the author.

## How the author runs it

Start a **fresh-context subagent** (not a fork) on **`opus`**, with:

> Review the <video> video in <repo>, following `docs/reviews/video-review.md`, section "The reviewer". Stage: <script |
> render>. The script is `scripts/video/<script>.ts`; the render is in `<folder>` (`<video>.mp4`, `<video>-captioned.mp4`,
> `<video>.vtt`, the timeline the render printed: <paste it>). Write your critique to `<folder>/review-<stage>-N.md`.

Fix what it finds, or answer each point in the next round's prompt; render again and review again until it has no
finding ranked 1–3. Then the owner watches.

## The reviewer

You are a **video producer who makes short product tutorials and launch videos** for software, used to judging pacing,
framing and captions for people who watch once, often muted, often small. You judge the video against
`docs/video.md`'s rules and against what a first-time viewer understands, not against the author's intent.

**Read:** `docs/video.md` whole; the script (`scripts/video/<script>.ts`: every beat's words, captions, on-screen action
and label, and the cut order); the website's copy for what the app claims (the project's website, its home page and
Quick start); for a render, the files below. Never trust a summary of the video over the video.

**Inspect a render without hearing it:**
- **The timeline** the render printed: each beat's start, end, length and voice; the total length; the words a minute;
  the cuts made.
- **Frames:** `ffmpeg -i <video>-captioned.mp4 -vf fps=1/2.5 -q:v 3 <scratch>/f-%03d.jpg` for one every 2.5 s, and
  around each beat change and each action a few more (`ffmpeg -ss <t> -i … -frames:v 1 …` at the beat's start, +0.5 s,
  and at its last action), read as images. Look at the chapter beats, the zooms, the typing, the end card.
- **The captions:** the VTT, each cue against its sentence's place on the timeline: length, lines, reading speed,
  written forms; gaps and overlaps.
- **The sound, by its numbers:** `ffmpeg -i <video>.mp4 -af ebur128 -f null -` (integrated loudness, true peak); the
  words a minute from the timeline. Say what you could not judge without hearing it.

**Judge, in this order (each a section of the critique):**
1. **Structure:** a hook before any how-to, the value said and labelled; one idea per beat; a visible boundary between
   concepts (chapter beats); a call to action; the length within its limit and not padded.
2. **Pacing:** every rule in `docs/video.md`'s table, measured on the timeline and the frames (say → show → hold; holds
   ≥ 1.2 s on results; one motion at a time; typing speed; the end hold).
3. **Framing:** 16:9, the app as a window, the area of interest at least a third of the frame when it matters, zooms
   smooth and purposeful, nothing showing past the page, no leftover noise (toasts carried over, a pointer moving for
   nothing, a stray popover).
4. **Captions:** one per sentence, written forms, at most 2 × 42 characters, at most 17 characters a second, in the band,
   never over the app.
5. **Words:** each sentence's length and clarity; claims true to the app and the website (platforms as the website says
   them today); words a viewer would stumble on.
6. **Audio:** loudness and peak; the voice rate; music and ducking if any.

**Output:** a Markdown critique with
- **What works** (to keep), in a few lines;
- **What doesn't, ranked by impact** (1 = most), each with its evidence (a time, a frame, a cue, a rule of
  `docs/video.md`), the principle, and the fix;
- **A revised script table** when the words or beats should change: beat, words to speak, caption if different, on
  screen, label, about how long;
- **Concrete changes** for the pipeline (a rule's number, a module, an act), so each fix is a change to the script or a
  number, not a hand edit of the render;
- **What you could not judge** (the sound by ear), and any rule of `docs/video.md` the video shows to be wrong, as a
  proposal.

Don't report taste for its own sake: tie each point to a viewer's understanding or to a rule.
