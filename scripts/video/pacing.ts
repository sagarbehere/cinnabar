/**
 * The pacing rules of Cinnabar's videos (docs/video.md, "Pacing"), as numbers the timeline and the recording read. A
 * rule changes here and in docs/video.md together. A rendering detail (a fade, a settling wait) lives beside its code.
 */

export const PACING = {
  /**
   * The voice (macOS's, installed in Settings → Accessibility → Spoken Content), spoken at its own rate: a voice given
   * `say -r` sounds sped up (the owner, 2026-11-29, comparing Ava at 200 and at her own), so the pace comes from the
   * pauses below, never from the rate. Tom (Enhanced): the owner's pick over Ava (Premium), both at their own rate.
   */
  voice: 'Tom (Enhanced)',
  /** The picture alone before the first word (the opening beat). */
  opening: 2.0,
  /** Before a beat's first sentence. */
  lead: 0.5,
  /** Between two sentences of one beat. */
  gap: 0.4,
  /** After a beat's last sentence, before the next beat. */
  breath: 1.0,
  /** A beat's last change on screen stays still at least this long before the next beat. */
  hold: 1.2,
  /** A chapter beat: no voice, the zoom out and the chapter's label. */
  chapter: 1.6,
  /** …and at least this long after its zoom out has settled, so its label is fully shown about 1.2 s. */
  chapterAfterStill: 1.6,
  /** The end card after the last word. */
  endHold: 3.0,
  /** Typing speed, characters a second: a task's text, and a short search. */
  typeCps: 8,
  searchCps: 4,
  /** A zoom's glide, and the pointer's. */
  zoomSec: 0.6,
  glideSec: 0.6,
  /** A ring's glide from one place to the next: set off this long before its word. */
  ringSec: 0.35,
  /** A key badge stays this long after its press. */
  badgeSec: 1.2,
  /** The pointer fades out after this long without moving. */
  pointerIdleSec: 2.0,
} as const;

/** The script's limits on words (docs/video.md, "Structure"). */
export const WORDS = {
  perSentence: 12,
  sentencesPerBeat: 2,
  perBeat: 20,
} as const;

/** The captions' limits (docs/video.md, "Captions"). */
export const CAPTIONS = {
  lineChars: 42,
  lines: 2,
  /** Reading speed, characters a second, at most. */
  cps: 17,
  /** A cue starts this long before its clip and ends this long after it (or at the next cue). */
  before: 0.1,
  after: 0.4,
} as const;

/** The whole video's limits: its spoken words a minute, holds included, and its length (docs/video.md, "Length"). */
export const LIMITS = {
  /** Above this, the video talks too much for its length: the build fails. */
  wordsPerMinute: 135,
  /** As long as it needs; at most this long… */
  lengthSec: 120,
  /**
   * …with this much over tolerated; above it, beats are cut in the script's cut order. 2:15, and "slightly" over it
   * rather than lose a beat (the owner, 2026-11-29): 2:23, to keep the preview line.
   */
  toleratedSec: 143,
} as const;

/**
 * The social cut's length (docs/video.md, "The social cut"): about 45 s, up to 60 s (the owner, 2026-12-27, over
 * "Versions"' 30–40 s: its assistant's waits are Claude's own, never sped up); past that the build fails.
 */
export const SOCIAL = { lengthSec: 45, toleratedSec: 60 } as const;
