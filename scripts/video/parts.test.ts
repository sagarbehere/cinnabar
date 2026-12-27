import { describe, expect, it } from 'vitest';
import { burnedArgs, duckExpr, levelArgs, measureArgs, narrationArgs, parseMeasured, pictureArgs } from './assembly';
import { afinfoSeconds, speechSpans, narrationClips } from './audio';
import { badgeHtml, captionHtml, chapterHtml, chipsHtml, endCardHtml, matHtml, siteHost, veilHtml } from './cards';
import { concatList, onScriptClock } from './frames';
import { badgeLabel, playwrightKeys } from './keys';
import { canvasFor } from './zoom';

const canvas = canvasFor(
  { width: 1920, height: 1080 },
  { width: 1280, height: 800 },
  { share: 0.88, top: 20, titleBar: 40 },
);
const look = { tokensCss: ':root{}', fontFaces: '' };

describe('the quickstart’s parts', () => {
  it('shows each key as the app writes it on a Mac, a lone named key with its name', () => {
    expect(['N', 'Shift+N', 'Mod+K', 'Enter', 'Space', 'Escape'].map(badgeLabel)).toEqual([
      'N',
      '⇧N',
      '⌘K',
      '⏎ Enter',
      'Space',
      'Esc',
    ]);
  });

  it('presses Mod as Meta and a lone letter in lower case, so N doesn’t press Shift', () => {
    expect(['N', 'Shift+N', 'Mod+K', 'Enter', 'Mod++'].map(playwrightKeys)).toEqual([
      'n',
      'Shift+n',
      'Meta+k',
      'Enter',
      'Meta++',
    ]);
  });

  it('reads a length from afinfo’s report; a report without one throws', () => {
    expect(afinfoSeconds('Data format: 1 ch\nestimated duration: 5.256553 sec\naudio bytes: 1')).toBe(5.256553);
    expect(() => afinfoSeconds('nothing')).toThrow('afinfo gave no duration');
  });

  it('writes the site as on the card; a fork without a website has no end card', () => {
    expect(siteHost('https://cinnabar.app')).toBe('cinnabar.app');
    expect(() => siteHost(null)).toThrow('names no website');
  });

  it('draws a caption’s lines in the band under the window, in the app’s tokens, its text escaped', () => {
    const html = captionHtml(look, ['a <b> & c', 'two'], canvas);
    expect(html).toContain('a &lt;b&gt; &amp; c<br>two');
    expect(html).toContain('var(--toast-ink)');
    expect(html).toContain(`top:${canvas.band.y}px`);
  });

  it('draws the mat with a hole where the app is, its title bar above it named, and a chapter’s number apart from its name', () => {
    const mat = matHtml(look, canvas, 'A <name>');
    expect(mat).toContain(`M${canvas.window.x} ${canvas.window.y}H${canvas.window.x + canvas.window.width}`);
    expect(mat).toContain(`left:${canvas.frame.x}px;top:${canvas.frame.y}px`);
    expect(mat).toContain('<span>A &lt;name&gt;</span>');
    expect(chapterHtml(look, '2 · Break it down', canvas)).toContain('<b>2</b>Break it down');
    expect(veilHtml(look, canvas)).toContain(`left:${canvas.window.x}px;top:${canvas.window.y}px`);
  });

  it('draws the chips up to the one given on their tray, so each fades in over the last', () => {
    const html = chipsHtml(look, ['Private', 'Open source', 'Works offline'], 1, canvas);
    expect(html).toContain(`width:${canvas.window.width - 44}px`); // the tray across the window from the first chip on
    expect(html).toContain('<div><span>Private</span><span>Open source</span></div>');
  });

  it('holds each frame until the next, from the one on screen at the start to the end', () => {
    const list = concatList(
      [
        { file: 'b.jpg', t: 11 },
        { file: 'a.jpg', t: 9 },
        { file: 'c.jpg', t: 12.5 },
        { file: 'late.jpg', t: 20 },
      ],
      10,
      14,
    );
    expect(list).toBe(
      "ffconcat version 1.0\nfile 'a.jpg'\nduration 1.0000\nfile 'b.jpg'\nduration 1.5000\nfile 'c.jpg'\nduration 1.5000\nfile 'c.jpg'\n",
    );
    expect(() => concatList([{ file: 'x.jpg', t: 11 }], 10, 12)).toThrow('no frame was on screen');
  });

  it('moves the browser’s frame stamps onto the script’s clock by the least delay seen', () => {
    const frames = onScriptClock([
      { file: 'a', stamp: 100, arrival: 1000.05 },
      { file: 'b', stamp: 101, arrival: 1001.02 },
    ]);
    expect(frames.map((f) => f.t)).toEqual([1000.02, 1001.02].map((t) => expect.closeTo(t, 6)));
  });

  it('mixes each sentence at its time; music, when given, ducked under the voice', () => {
    const clips = [
      { file: 'a.aiff', at: 0.8, sec: 2 },
      { file: 'b.aiff', at: 6.9, sec: 1 },
    ];
    const mix = narrationArgs(clips, 12, 'out.wav').join(' ');
    expect(mix).toContain('adelay=800|800');
    expect(mix).toContain('adelay=6900|6900');
    expect(mix).toContain('apad=whole_dur=12.000');
    expect(mix).not.toContain('volume');
    expect(mix).toContain('alimiter=limit=0.5'); // peaks held down, so the linear level reaches −16 LUFS
    const withMusic = narrationArgs(clips, 12, 'out.wav', 'm.mp3').join(' ');
    expect(withMusic).toContain('-stream_loop -1 -i m.mp3');
    expect(withMusic).toContain("volume='");
  });

  it('ducks the music by its dip over each voice span, falling before and rising after', () => {
    const expr = duckExpr([{ start: 2, end: 4 }]);
    expect(expr).toContain('clip((t-1.850)/0.15,0,1)*clip((4.400-t)/0.4,0,1)');
    expect(duckExpr([])).toMatch(/\*0\)$/);
  });

  it('sets the recording in the window under the mat, fades each label over its span, then fades into the end card', () => {
    const args = pictureArgs({
      frames: 'f',
      canvas,
      mat: 'mat.png',
      overlays: [
        { file: 'l.png', start: 2, end: 4 },
        { file: 'b.png', start: 5, end: 6.2, fade: { in: 0.15, out: 0.2 } },
      ],
      card: 'c.png',
      cardAt: 48,
      totalSec: 55,
      out: 'p.mp4',
    });
    const graph = args[args.indexOf('-filter_complex') + 1] as string;
    expect(graph).toContain(`scale=${canvas.window.width}:${canvas.window.height}`);
    expect(graph).toContain(`overlay=${canvas.window.x}:${canvas.window.y}`);
    expect(graph).toContain(
      "fade=t=in:st=2.000:d=0.25:alpha=1,fade=t=out:st=3.750:d=0.25:alpha=1[l0];[s0][l0]overlay=0:0:enable='between(t,2.000,4.000)'[s1]",
    );
    expect(graph).toContain('fade=t=in:st=5.000:d=0.15:alpha=1,fade=t=out:st=6.000:d=0.2:alpha=1');
    expect(graph).toContain('offset=48.000'); // from the card's start: the beat before holds its result whole
    expect(args.join(' ')).toContain('-t 7.000 -i c.png');
  });

  it('draws a side of 0 as a cut, with no fade filter, so no frame at the cut is left blank', () => {
    const args = pictureArgs({
      frames: 'f',
      canvas,
      mat: 'mat.png',
      overlays: [
        { file: 'a.png', start: 0, end: 3, fade: { in: 0, out: 0 } },
        { file: 'b.png', start: 3, end: 5, fade: { in: 0, out: 0.25 } },
      ],
      card: 'c.png',
      cardAt: 8,
      totalSec: 10,
      out: 'p.mp4',
    });
    const graph = args[args.indexOf('-filter_complex') + 1] as string;
    expect(graph).toContain("[3:v]format=rgba[l0];[s0][l0]overlay=0:0:enable='between(t,0.000,3.000)'");
    expect(graph).toContain('[4:v]format=rgba,fade=t=out:st=4.750:d=0.25:alpha=1[l1]');
    expect(graph).not.toContain('d=0:');
  });

  it('levels the sound in two passes: measures it, then levels it linearly by what was measured', () => {
    expect(measureArgs('raw.wav').join(' ')).toContain('loudnorm=I=-16:TP=-2:LRA=11:print_format=json');
    const report =
      'noise\n[Parsed_loudnorm_0 @ 0x1]\n{\n"input_i" : "-20.1",\n"input_tp" : "-4.0",\n"input_lra" : "6.0",\n"input_thresh" : "-30.5",\n"target_offset" : "0.3"\n}\n';
    const m = parseMeasured(report);
    expect(m.input_i).toBe('-20.1');
    const level = levelArgs('raw.wav', m, 12, 'out.wav').join(' ');
    expect(level).toContain(
      'measured_I=-20.1:measured_TP=-4.0:measured_LRA=6.0:measured_thresh=-30.5:offset=0.3:linear=true',
    );
    expect(level).toContain('apad=whole_dur=12.000');
    expect(() => parseMeasured('no json here')).toThrow('no measurement');
  });

  it('draws a key’s badge in the caption band, just right of the widest caption, outside the window', () => {
    const html = badgeHtml(look, '⇧N', canvas);
    expect(html).toContain(`top:${canvas.band.y}px`);
    expect(html).toContain(`padding-left:${canvas.size.width / 2 + 384}px`);
    expect(html).toContain('<kbd>⇧N</kbd>');
  });

  it('burns each caption in over its cue’s span only', () => {
    const args = burnedArgs({
      picture: 'p.mp4',
      narration: 'n.wav',
      bands: [
        { file: '0.png', cue: { start: 0, end: 3, text: 'a' } },
        { file: '1.png', cue: { start: 3, end: 7, text: 'b' } },
      ],
      out: 'o.mp4',
    });
    const graph = args[args.indexOf('-filter_complex') + 1];
    expect(graph).toBe(
      "[0:v][2:v]overlay=0:0:enable='between(t,0.000,3.000)'[o0];[o0][3:v]overlay=0:0:enable='between(t,3.000,7.000)'[v]",
    );
  });
});

describe('a reading cut into sentences', () => {
  it('finds the speech between the silences ffmpeg reports, leading and trailing silence and a click left out', () => {
    const log = [
      '[silencedetect @ 0x1] silence_start: 0',
      '[silencedetect @ 0x1] silence_end: 1.2 | silence_duration: 1.2',
      '[silencedetect @ 0x1] silence_start: 3.4',
      '[silencedetect @ 0x1] silence_end: 5.0 | silence_duration: 1.6',
      '[silencedetect @ 0x1] silence_start: 5.1', // a click, 0.1 s: not a sentence
      '[silencedetect @ 0x1] silence_end: 6.3 | silence_duration: 1.2',
      '[silencedetect @ 0x1] silence_start: 9.0',
    ].join('\n');
    expect(speechSpans(log, 10)).toEqual([
      { start: 1.2, end: 3.4 },
      { start: 6.3, end: 9.0 },
    ]);
  });
});

describe('the narration’s clips', () => {
  it('takes the reading’s clips for as many sentences as it holds, the voice for the rest', () => {
    const spoken: string[] = [];
    const clips = narrationClips(['a', 'b', 'c'], ['read a'], (s) => (spoken.push(s), `say ${s}`));
    expect([clips, spoken]).toEqual([
      ['read a', 'say b', 'say c'],
      ['b', 'c'],
    ]);
  });
});

describe('the end card of a fork without a website', () => {
  it('draws no site line rather than failing', () => {
    const card = endCardHtml(look, { name: 'X', line: 'l', site: null, action: 'a', iconSrc: 'data:,' });
    expect(card).not.toContain('class="site"');
  });
});
