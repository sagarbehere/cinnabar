// [UI-23] ADR 171: reading Add a device's code with the camera, on the device that joins. The decoder (jsQR) is named
// only here and loaded when a scan starts; the camera, the frames and the canvas come from the host, so a test fakes them.
import { SCAN_CAMERA_IDEAL_PX, SCAN_EVERY_MS, SCAN_PICTURE_MAX_PX } from './timing';

/** A picture's pixels, as a canvas gives them (RGBA). */
export interface Picture {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** What the scanner needs of the page: the camera, the animation frames, and the video's picture. */
export interface CameraHost {
  open: () => Promise<MediaStream>;
  frame: (callback: (now: number) => void) => number;
  cancelFrame: (handle: number) => void;
  /** The video's current picture, or null while it has none yet. */
  picture: (video: HTMLVideoElement) => Picture | null;
}

/**
 * How a scan ended: a code it was asked for; stopped (Cancel, the dialog closed); no camera (refused, none, or it ended; with the
 * browser's reason); or a read that failed (the decoder didn't load or threw; R-231: not the camera's fault, so not its words).
 */
export type ScanEnd = { read: string } | 'stopped' | { unavailable: unknown } | { failed: unknown };

type Decode = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: { inversionAttempts: 'dontInvert' },
) => { data: string } | null;
let decoder: Promise<Decode> | null = null;

/**
 * The text of the code in a picture, or null when it holds none (ADR 171: jsQR, loaded once, on the first read). Only dark on
 * light is tried: the app draws its codes so in both themes (`--qr-dark`, `--qr-light`), and the inverted pass doubles a read.
 */
export async function readCode(picture: Picture): Promise<string | null> {
  decoder ??= import('jsqr').then(
    (m) => m.default as Decode,
    (reason: unknown) => {
      decoder = null; // a load that failed (offline, a deploy in between) is tried again at the next scan
      throw reason;
    },
  );
  const decode = await decoder;
  return decode(picture.data, picture.width, picture.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
}

/** The video element as the scanner uses it. */
export type ScanVideo = Pick<HTMLVideoElement, 'play'> & { srcObject: MediaProvider | null };

/**
 * Shows the camera in `video` and reads its picture every SCAN_EVERY_MS until a code `wanted` accepts (a code another app
 * made is read past), `stop()`, or the camera can't be had. The camera is let go however it ends.
 */
export function scanCamera(
  video: ScanVideo,
  wanted: (text: string) => boolean,
  host: CameraHost,
): { stop: () => void; ended: Promise<ScanEnd> } {
  let stream: MediaStream | null = null;
  let handle: number | null = null;
  let finished = false;
  let last = Number.NEGATIVE_INFINITY;
  let finish: (end: ScanEnd) => void = () => undefined;
  const ended = new Promise<ScanEnd>((resolve) => (finish = resolve));
  const end = (how: ScanEnd) => {
    if (finished) return;
    finished = true;
    if (handle !== null) host.cancelFrame(handle);
    for (const track of stream?.getTracks() ?? []) track.stop();
    video.srcObject = null;
    finish(how);
  };
  const look = async (now: number) => {
    handle = null;
    if (finished) return;
    if (now - last >= SCAN_EVERY_MS) {
      last = now;
      const picture = host.picture(video as HTMLVideoElement);
      const text = picture ? await readCode(picture) : null;
      if (finished) return;
      if (text !== null && wanted(text)) return end({ read: text });
    }
    handle = host.frame(next);
  };
  // A read that fails (the decoder's chunk didn't load, or it threw) ends the scan: the camera isn't left on reading nothing.
  const next = (now: number) => void look(now).catch((reason: unknown) => end({ failed: reason }));
  host
    .open()
    .then(async (opened) => {
      if (finished) {
        for (const track of opened.getTracks()) track.stop(); // stopped while the camera was being opened
        return;
      }
      stream = opened;
      // The camera ended (another app took it): the picture would stay black, so the scan ends. Whether iOS ends or mutes it while
      // the installed app is in the background is the owner's iPhone check (ADR 171); nothing is built for a mute until then.
      for (const track of opened.getTracks())
        track.addEventListener('ended', () => end({ unavailable: 'the camera stopped' }));
      video.srcObject = opened;
      await video.play();
      if (!finished) handle = host.frame(next); // a Cancel while the picture was starting asks for no frame
    })
    .catch((reason: unknown) => end({ unavailable: reason }));
  return { stop: () => end('stopped'), ended };
}

/** The browser's camera, frames and canvas, for `scanCamera`: the back camera first, the picture at most SCAN_PICTURE_MAX_PX wide. */
export function browserCamera(
  win: Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame' | 'document' | 'navigator'>,
): CameraHost {
  const canvas = win.document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  return {
    // The back camera, at a size that shows a code on another screen sharply; the picture read is scaled down to SCAN_PICTURE_MAX_PX.
    open: () =>
      win.navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: SCAN_CAMERA_IDEAL_PX } },
        audio: false,
      }),
    frame: (callback) => win.requestAnimationFrame(callback),
    cancelFrame: (h) => win.cancelAnimationFrame(h),
    picture: (video) => {
      if (!context || video.readyState < video.HAVE_CURRENT_DATA || !video.videoWidth) return null;
      const scale = Math.min(1, SCAN_PICTURE_MAX_PX / video.videoWidth);
      const [width, height] = [Math.round(video.videoWidth * scale), Math.round(video.videoHeight * scale)];
      if (canvas.width !== width || canvas.height !== height) [canvas.width, canvas.height] = [width, height]; // a resize clears and reallocates it
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      return context.getImageData(0, 0, canvas.width, canvas.height);
    },
  };
}
