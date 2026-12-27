/**
 * The ffmpeg commands that put the video together from the timeline (docs/video.md, "Framing", "Captions", "Audio"):
 * the narration mixed at each sentence's time (and music, ducked under it, when given); the recording set as a window on
 * the canvas under its mat, the labels faded in and out over it, cross-faded into the end card; the captions as a soft
 * track and burned in. Each returns ffmpeg's arguments.
 */
import type { Cue } from './timeline';
import type { Canvas } from './zoom';

export const FPS = 30;
/** The cross-fade into the end card, from its first beat's start (so the beat before holds its result whole). */
export const CARD_FADE = 0.5;
/** A label's fade in and out, unless it gives its own. */
export const LABEL_FADE = 0.25;

/** Music under the voice (docs/video.md, "Audio"): its level alone, and how far it dips while the voice speaks. */
const MUSIC = { bedDb: -12, underDb: -18, downSec: 0.15, upSec: 0.4 } as const;

const db = (d: number) => 10 ** (d / 20);

/**
 * The music's gain over time as an ffmpeg expression of `t`: MUSIC.bedDb, dipping MUSIC.underDb further over each voice
 * span, falling over MUSIC.downSec before it and rising over MUSIC.upSec after it.
 */
export function duckExpr(spans: readonly { start: number; end: number }[]): string {
  const { downSec: d, upSec: u } = MUSIC;
  const dips = spans.map(
    (s) => `clip((t-${(s.start - d).toFixed(3)})/${d},0,1)*clip((${(s.end + u).toFixed(3)}-t)/${u},0,1)`,
  );
  const dip = dips.length === 0 ? '0' : `min(1,${dips.join('+')})`;
  return `${db(MUSIC.bedDb).toFixed(4)}*(1-${(1 - db(MUSIC.underDb)).toFixed(4)}*${dip})`;
}

/**
 * A limiter on the voice's peaks (−6 dBFS) before the levelling: Tom's few loud syllables would otherwise keep a linear
 * level from reaching −16 LUFS under the peak target.
 */
const LIMIT = 'alimiter=limit=0.5:level=false:attack=2:release=50';

/**
 * The sound, unlevelled (`levelArgs` levels it), its peaks limited: each clip delayed to its time, mixed at 48 kHz, padded to the video's
 * length; with `music`, the track looped under it, ducked by `duckExpr` over the clips.
 */
export function narrationArgs(
  clips: readonly { file: string; at: number; sec: number }[],
  totalSec: number,
  out: string,
  music?: string,
): string[] {
  const total = totalSec.toFixed(3);
  const inputs = clips.flatMap((v) => ['-i', v.file]);
  const delayed = clips.map((v, i) => {
    const ms = Math.round(v.at * 1000);
    return `[${i}:a]aresample=48000,adelay=${ms}|${ms}[v${i}]`;
  });
  const voice = `${clips.map((_, i) => `[v${i}]`).join('')}amix=inputs=${clips.length}:normalize=0:duration=longest,${LIMIT},apad=whole_dur=${total},atrim=0:${total}`;
  if (music === undefined)
    return ['-y', ...inputs, '-filter_complex', [...delayed, `${voice}[a]`].join(';'), '-map', '[a]', '-ac', '1', out];
  const spans = clips.map((c) => ({ start: c.at, end: c.at + c.sec }));
  const bed = `[${clips.length}:a]aresample=48000,atrim=0:${total},volume='${duckExpr(spans)}':eval=frame[m]`;
  const graph = [...delayed, `${voice}[vo]`, bed, `[vo][m]amix=inputs=2:normalize=0:duration=first[a]`];
  return [
    '-y',
    ...inputs,
    '-stream_loop',
    '-1',
    '-i',
    music,
    '-filter_complex',
    graph.join(';'),
    '-map',
    '[a]',
    '-ac',
    '2',
    out,
  ];
}

/**
 * The loudness the sound is levelled to (docs/video.md, "Audio"): −16 LUFS; the true peak aimed at −2 dBTP, so the AAC
 * encoding, which lifts peaks a little, still lands under −1.5.
 */
const LOUDNESS = 'I=-16:TP=-2:LRA=11';

/** The first pass of the levelling: ffmpeg measures the sound and prints its loudness as JSON. */
export const measureArgs = (input: string): string[] => [
  '-i',
  input,
  '-af',
  `loudnorm=${LOUDNESS}:print_format=json`,
  '-f',
  'null',
  '-',
];

/** The loudness the first pass measured, read from ffmpeg's report (its last JSON block). */
export interface Measured {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
}

export function parseMeasured(report: string): Measured {
  const json = report.slice(report.lastIndexOf('{'), report.lastIndexOf('}') + 1);
  const m = JSON.parse(json || 'null') as Partial<Measured> | null;
  if (!m?.input_i || !m.input_tp || !m.input_lra || !m.input_thresh || !m.target_offset)
    throw new Error(`loudnorm gave no measurement:\n${report.slice(-600)}`);
  return m as Measured;
}

/**
 * The second pass: the sound levelled linearly by what was measured, then its timestamps counted afresh and padded to
 * the video's length (loudnorm shifts them, which left the pad short).
 */
export function levelArgs(input: string, m: Measured, totalSec: number, out: string): string[] {
  const total = totalSec.toFixed(3);
  const measured = `measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}`;
  return [
    '-y',
    '-i',
    input,
    '-af',
    `loudnorm=${LOUDNESS}:${measured}:linear=true,aresample=48000,asetpts=N/SR/TB,apad=whole_dur=${total},atrim=0:${total}`,
    out,
  ];
}

const H264 = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];

/** A picture drawn over the canvas for a span, faded in and out. */
export interface Overlay {
  file: string;
  start: number;
  end: number;
  /** Its fade in and out (LABEL_FADE when not given); 0 for a cut. */
  fade?: { in: number; out: number };
}

/**
 * The picture: the recording (an ffconcat list of frames, until the end card's fade is over) scaled into the canvas's
 * window, the mat over it, each overlay faded in and out over its span, then cross-faded into the end card at `cardAt`;
 * exactly `totalSec` long (the last frame held if the fade comes out a frame or two short), at FPS frames a second.
 */
export function pictureArgs(o: {
  frames: string;
  canvas: Canvas;
  mat: string;
  overlays: readonly Overlay[];
  card: string;
  cardAt: number;
  totalSec: number;
  out: string;
}): string[] {
  const { canvas } = o;
  const offset = o.cardAt;
  const norm = `fps=${FPS},format=yuv420p,setsar=1,settb=AVTB`;
  const size = `${canvas.size.width}x${canvas.size.height}`;
  const labelInputs = o.overlays.flatMap((l) => [
    '-loop',
    '1',
    '-framerate',
    String(FPS),
    '-t',
    (l.end + 0.1).toFixed(3),
    '-i',
    l.file,
  ]);
  const labels = o.overlays.map((l, i) => {
    const { in: fin, out: fout } = l.fade ?? { in: LABEL_FADE, out: LABEL_FADE };
    // a side of 0 is a cut: no fade filter at all (a fade of a sliver left a frame landing in it blank)
    const fades = [
      ...(fin > 0 ? [`fade=t=in:st=${l.start.toFixed(3)}:d=${fin}:alpha=1`] : []),
      ...(fout > 0 ? [`fade=t=out:st=${(l.end - fout).toFixed(3)}:d=${fout}:alpha=1`] : []),
    ];
    return `[${i + 3}:v]${['format=rgba', ...fades].join(',')}[l${i}];[s${i}][l${i}]overlay=0:0:enable='between(t,${l.start.toFixed(3)},${l.end.toFixed(3)})'[s${i + 1}]`;
  });
  const n = o.overlays.length;
  const graph = [
    `color=c=black:s=${size}:r=${FPS}:d=${o.totalSec.toFixed(3)}[bg]`,
    `[0:v]fps=${FPS},scale=${canvas.window.width}:${canvas.window.height}:flags=lanczos,setsar=1[win]`,
    `[bg][win]overlay=${canvas.window.x}:${canvas.window.y}[w]`,
    `[w][2:v]overlay=0:0[s0]`,
    ...labels,
    `[s${n}]${norm}[rec];[1:v]${norm}[card]`,
    `[rec][card]xfade=transition=fade:duration=${CARD_FADE}:offset=${offset.toFixed(3)},tpad=stop_mode=clone:stop_duration=1,trim=0:${o.totalSec.toFixed(3)}[v]`,
  ];
  return [
    '-y',
    ...['-f', 'concat', '-safe', '0', '-i', o.frames],
    ...['-loop', '1', '-framerate', String(FPS), '-t', (o.totalSec - offset).toFixed(3), '-i', o.card],
    ...['-loop', '1', '-framerate', String(FPS), '-t', o.totalSec.toFixed(3), '-i', o.mat],
    ...labelInputs,
    ...['-filter_complex', graph.join(';')],
    ...['-map', '[v]', ...H264, '-r', String(FPS), o.out],
  ];
}

/**
 * The video with the sound (AAC) and the captions as a soft subtitle track (mov_text, English). The streams are made the
 * same length, so no `-shortest`, which drops a copied video's last frames.
 */
export function softArgs(o: { picture: string; narration: string; vtt: string; out: string }): string[] {
  return [
    '-y',
    ...['-i', o.picture, '-i', o.narration, '-i', o.vtt],
    ...['-map', '0:v', '-map', '1:a', '-map', '2:s'],
    ...['-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-c:s', 'mov_text'],
    ...['-metadata:s:s:0', 'language=eng', '-metadata:s:a:0', 'language=eng', '-movflags', '+faststart'],
    o.out,
  ];
}

/** The video with each cue's band (a full-frame transparent picture) drawn over it for the cue's span, and the sound. */
export function burnedArgs(o: {
  picture: string;
  narration: string;
  bands: readonly { file: string; cue: Cue }[];
  out: string;
}): string[] {
  const inputs = o.bands.flatMap((b) => ['-i', b.file]);
  let last = '0:v';
  const chain = o.bands.map((b, i) => {
    const next = i === o.bands.length - 1 ? 'v' : `o${i}`;
    const step = `[${last}][${i + 2}:v]overlay=0:0:enable='between(t,${b.cue.start.toFixed(3)},${b.cue.end.toFixed(3)})'[${next}]`;
    last = next;
    return step;
  });
  return [
    '-y',
    ...['-i', o.picture, '-i', o.narration, ...inputs],
    ...['-filter_complex', chain.join(';'), '-map', '[v]', '-map', '1:a'],
    ...H264,
    ...['-c:a', 'aac', '-b:a', '192k', '-ar', '48000', o.out],
  ];
}

/** The poster: one frame at `at` seconds, as a JPEG. */
export const posterArgs = (picture: string, at: number, out: string): string[] => [
  '-y',
  ...['-ss', at.toFixed(3), '-i', picture, '-frames:v', '1', '-q:v', '2', out],
];
