/**
 * What the recording draws over the app and does to its page (headless Chromium draws no pointer): a pointer that
 * follows the mouse, with a ripple on each press, fading out when idle; a ring around an area; the zoom, a transform of
 * the page's body (zoom.ts), the viewport kept from scrolling, the window's edges softened while zoomed, and a spotlight
 * that fades back what is around an area; and hiding the toast on screen. Each is a call on `window` (HOOKS). The key
 * badges are drawn in the composite (assembly.ts), outside the window. Drawn outside the body, so the zoom doesn't move them. Colours are the app's tokens; its sizes the video's own (docs/video.md's proposed exception to tokens.css). Given
 * to the page as source text (`addInitScript`, on every load): a function compiled by tsx carries helpers the page lacks.
 */
import { PACING } from './pacing';

/** A ring's fade in and out, seconds (record.ts sets a ring off this early when none is on screen). */
export const RING_FADE = 0.25;

/** The calls on the page. */
export const HOOKS = {
  zoom: '__videoZoom',
  spot: '__videoSpot',
  ring: '__videoRing',
  hideToast: '__videoHideToast',
  restPointer: '__videoRestPointer',
} as const;

const CSS = `
html{overflow:hidden}
body{transform-origin:0 0;transition:transform var(--video-zoom-ms,600ms) cubic-bezier(.65,0,.35,1)}
html.video-zoomed .qe-list{visibility:hidden}
[data-video-hidden]{opacity:0!important;transition:opacity .3s}
#video-pointer{position:fixed;left:0;top:0;width:28px;height:28px;z-index:2147483647;pointer-events:none;
  transform:translate(-100px,-100px);transition:opacity .3s;
  filter:drop-shadow(0 1px 1.5px color-mix(in srgb,var(--shade) 45%,transparent))}
#video-pointer.idle{opacity:0}
.video-ripple{position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;z-index:2147483646;
  pointer-events:none;background:color-mix(in srgb,var(--acc) 30%,transparent);
  border:2px solid color-mix(in srgb,var(--acc) 70%,transparent);animation:video-ripple .5s ease-out forwards}
@keyframes video-ripple{from{transform:scale(.3);opacity:1}to{transform:scale(1.25);opacity:0}}
#video-vignette{position:fixed;inset:0;z-index:2147483640;pointer-events:none;opacity:0;transition:opacity .4s;
  box-shadow:inset 0 0 44px 34px var(--bg)}
html.video-zoomed #video-vignette{opacity:1}
#video-spot{position:fixed;z-index:2147483641;pointer-events:none;border-radius:14px;opacity:0;transition:opacity .35s;
  box-shadow:0 0 50px 4000px color-mix(in srgb,var(--bg) 88%,transparent)}
#video-spot.on{opacity:1}
#video-ring{position:fixed;z-index:2147483645;pointer-events:none;border:3px solid var(--red);border-radius:12px;
  box-shadow:0 0 0 6px color-mix(in srgb,var(--red) 18%,transparent);opacity:0;
  transition:opacity ${RING_FADE}s,left ${PACING.ringSec}s ease-in-out,top ${PACING.ringSec}s ease-in-out,width ${PACING.ringSec}s ease-in-out,height ${PACING.ringSec}s ease-in-out}
#video-ring.on{opacity:1}`;

/** An arrow pointer, its tip 3px in and 2px down. */
const POINTER_SVG = `<svg viewBox="0 0 26 26" width="28" height="28"><path d="M3 2 L3 21 L8 16.5 L11.5 24 L14.6 22.6 L11.2 15.3 L18 15.3 Z" fill="var(--shade)" stroke="var(--pane)" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

const idleMs = PACING.pointerIdleSec * 1000;

/** The page script, as source text. */
const PAGE_SCRIPT = `(() => {
  function el(id, html) { var e = document.createElement('div'); e.id = id; e.innerHTML = html || ''; return e; }
  function mount() {
    if (document.getElementById('video-pointer')) return;
    var style = document.createElement('style');
    style.textContent = ${JSON.stringify(CSS)};
    var pointer = el('video-pointer', ${JSON.stringify(POINTER_SVG)});
    var ring = el('video-ring');
    var vignette = el('video-vignette');
    var spot = el('video-spot');
    document.documentElement.append(style, vignette, spot, pointer, ring);
    // the zoomed page overflows the viewport, and focusing a field would scroll it there: the zoom alone frames it
    window.addEventListener('scroll', function () {
      if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    }, true);
    var idle = 0;
    function wake() {
      pointer.classList.remove('idle');
      clearTimeout(idle);
      idle = setTimeout(function () { pointer.classList.add('idle'); }, ${idleMs});
    }
    window.addEventListener('mousemove', function (e) {
      pointer.style.transform = 'translate(' + (e.clientX - 3) + 'px,' + (e.clientY - 2) + 'px)';
      wake();
    }, true);
    window.addEventListener('mousedown', function (e) {
      wake();
      var ripple = document.createElement('div');
      ripple.className = 'video-ripple';
      ripple.style.left = e.clientX + 'px';
      ripple.style.top = e.clientY + 'px';
      document.documentElement.append(ripple);
      setTimeout(function () { ripple.remove(); }, 600);
    }, true);
    window[${JSON.stringify(HOOKS.spot)}] = function (rect) {
      if (!rect) { spot.classList.remove('on'); return; }
      spot.style.left = (rect.x - 14) + 'px';
      spot.style.top = (rect.y - 10) + 'px';
      spot.style.width = (rect.width + 28) + 'px';
      spot.style.height = (rect.height + 20) + 'px';
      spot.classList.add('on');
    };
    window[${JSON.stringify(HOOKS.zoom)}] = function (scale, x, y, ms) {
      document.body.style.setProperty('--video-zoom-ms', ms + 'ms');
      document.body.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
      document.documentElement.classList.toggle('video-zoomed', scale > 1.1);
    };
    window[${JSON.stringify(HOOKS.ring)}] = function (rect) {
      if (!rect) { ring.classList.remove('on'); return; }
      // a ring on screen glides to its next place (one ring sweeping a list); one appearing starts where it is
      var shown = ring.classList.contains('on');
      if (!shown) { ring.style.transition = 'none'; }
      ring.style.left = (rect.x - 10) + 'px';
      ring.style.top = (rect.y - 6) + 'px';
      ring.style.width = (rect.width + 20) + 'px';
      ring.style.height = (rect.height + 12) + 'px';
      if (!shown) { void ring.offsetWidth; ring.style.transition = ''; }
      ring.classList.add('on');
    };
    window[${JSON.stringify(HOOKS.restPointer)}] = function () {
      clearTimeout(idle);
      pointer.classList.add('idle');
    };
    window[${JSON.stringify(HOOKS.hideToast)}] = function () {
      var toast = document.querySelector('[role=status][aria-label=Notifications] .toast');
      if (!toast) return;
      toast.setAttribute('data-video-hidden', '');
      // a new message drawn in the same element shows again
      new MutationObserver(function (_, obs) { toast.removeAttribute('data-video-hidden'); obs.disconnect(); })
        .observe(toast, { childList: true, characterData: true, subtree: true });
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();`;

/** The page script that installs the pointer, the ring, the vignette, the spotlight and the calls. */
export const overlayScript = (): string => PAGE_SCRIPT;
