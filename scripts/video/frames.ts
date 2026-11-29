/**
 * The screencast's frames as a video: Chromium sends a frame only when the page changes, each stamped with its time, so
 * each frame is held until the next one, and ffmpeg's concat list says how long.
 */

/** A frame of the screencast: its file, and its time in seconds (the browser's stamp). */
export interface Frame {
  file: string;
  t: number;
}

/**
 * An ffconcat list of the frames shown from `start` to `end`: the frame on screen at `start` first, each held until the
 * next, the last until `end`. With none on screen at `start` it throws: the video would open on nothing.
 */
export function concatList(frames: readonly Frame[], start: number, end: number): string {
  const sorted = [...frames].sort((a, b) => a.t - b.t);
  const first = sorted.findLastIndex((f) => f.t <= start);
  if (first === -1) throw new Error('no frame was on screen when the recording started');
  const shown = sorted.slice(first).filter((f, i) => i === 0 || (f.t > start && f.t < end));
  const lines = ['ffconcat version 1.0'];
  shown.forEach((f, i) => {
    const from = i === 0 ? start : f.t;
    const to = shown[i + 1]?.t ?? end;
    lines.push(`file '${f.file}'`, `duration ${(to - from).toFixed(4)}`);
  });
  // The concat demuxer takes the last entry's duration only when a file follows it.
  lines.push(`file '${(shown.at(-1) as Frame).file}'`);
  return `${lines.join('\n')}\n`;
}

/** A frame as it came: the browser's stamp, and when it reached the script (seconds, the script's clock). */
export interface Arrived {
  file: string;
  stamp: number;
  arrival: number;
}

/**
 * The frames on the script's clock, which times the scenes: each stamp moved by the clocks' offset, taken as the least
 * delay of any frame (the browser's stamps are exact but on its own clock; arrivals are on ours but late by encoding).
 */
export function onScriptClock(frames: readonly Arrived[]): Frame[] {
  const offset = Math.min(...frames.map((f) => f.arrival - f.stamp));
  return frames.map((f) => ({ file: f.file, t: f.stamp + offset }));
}
