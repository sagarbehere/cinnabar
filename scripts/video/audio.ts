/** The narration: each sentence spoken by macOS `say` to a file, and its length as `afinfo` measures it. */
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { PACING } from './pacing';

/** A file's length in seconds, from `afinfo`'s report (`estimated duration: 5.256553 sec`). */
export function afinfoSeconds(report: string): number {
  const m = /estimated duration:\s*([\d.]+)\s*sec/.exec(report);
  if (!m) throw new Error(`afinfo gave no duration:\n${report}`);
  return Number(m[1]);
}

/** Speaks `line` in `voice` (PACING.voice unless given), at the voice's own rate, into `<dir>/<id>.aiff`; its path and length. */
export function speak(
  line: string,
  id: string,
  dir: string,
  voice: string = PACING.voice,
): { file: string; seconds: number } {
  const file = join(dir, `${id}.aiff`);
  execFileSync('say', ['-v', voice, '-o', file, line]);
  return { file, seconds: afinfoSeconds(execFileSync('afinfo', [file], { encoding: 'utf8' })) };
}

/** A stretch of a recording, seconds from its start. */
export interface Span {
  start: number;
  end: number;
}

/**
 * The speech in a recording `totalSec` long, between the silences ffmpeg's `silencedetect` reported in `log`
 * (`silence_start: 3.2` … `silence_end: 5.1`), in order; a stretch shorter than `minSpeech` (a click, a breath) isn't one.
 */
export function speechSpans(log: string, totalSec: number, minSpeech = 0.3): Span[] {
  const starts = [...log.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Math.max(0, Number(m[1])));
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const spans: Span[] = [];
  let from = 0;
  starts.forEach((start, i) => {
    if (start - from >= minSpeech) spans.push({ start: from, end: start });
    from = ends[i] ?? totalSec;
  });
  if (totalSec - from >= minSpeech) spans.push({ start: from, end: totalSec });
  return spans;
}

/** Room kept around each sentence cut from a reading: before it, and after it. */
const CUT_PAD = { before: 0.05, after: 0.15 };

/**
 * A reading of the script's sentences in order, a pause of a second or more between them (docs/video.md, "Audio": the
 * owner's own voice), cut into one clip a sentence in `dir`: their paths and lengths. More sentences heard than
 * `most` throws, naming both counts (a cough or a retake to cut out first).
 */
export function splitReading(file: string, dir: string, most: number): { file: string; seconds: number }[] {
  const total = afinfoSeconds(execFileSync('afinfo', [file], { encoding: 'utf8' }));
  const detect = spawnSync(
    'ffmpeg',
    ['-hide_banner', '-i', file, '-af', 'silencedetect=noise=-35dB:d=0.8', '-f', 'null', '-'],
    {
      encoding: 'utf8',
    },
  );
  if (detect.status !== 0) throw new Error(`ffmpeg couldn't read ${file}:\n${detect.stderr}`);
  const spans = speechSpans(detect.stderr, total);
  if (spans.length > most)
    throw new Error(`${file}: ${spans.length} sentences heard, the script has ${most}: cut a retake or a cough first`);
  return spans.map((s, i) => {
    const out = join(dir, `read${i}.wav`);
    const start = Math.max(0, s.start - CUT_PAD.before);
    const end = Math.min(total, s.end + CUT_PAD.after);
    execFileSync('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-ss',
      start.toFixed(3),
      '-to',
      end.toFixed(3),
      '-i',
      file,
      '-ac',
      '1',
      '-ar',
      '48000',
      out,
    ]);
    return { file: out, seconds: end - start };
  });
}

/**
 * Each sentence's clip, in order: the reading's, cut at its pauses, for as many as it holds; the rest spoken (`speakOne`).
 * A pause inside a sentence would shift every later clip onto the next caption: the count check in `splitReading`
 * catches only too many, so a reading is read in one breath a line (docs/video.md, "Audio").
 */
export function narrationClips<C>(
  sentences: readonly string[],
  read: readonly C[],
  speakOne: (said: string, i: number) => C,
): C[] {
  return sentences.map((said, i) => read[i] ?? speakOne(said, i));
}
