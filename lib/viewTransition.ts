/**
 * Opening a place from its card: the card's photo grows into the place page's header, using the
 * browser's view transitions (Safari 18 and Chrome). Where they aren't available, or the phone
 * asks for less motion, it's an ordinary page change.
 *
 * The card names its photo "place-photo" just before leaving; the place page's header carries the
 * same name and says when it has drawn, so the browser can morph one into the other.
 */

type StartViewTransition = (update: () => Promise<void>) => { finished: Promise<void> };

let drawn: (() => void) | null = null;
let arriving = false;

/** Call from a card's click. Returns false when it didn't take over, so the link works as normal. */
export function openPlace(e: React.MouseEvent, photo: Element | null | undefined, go: () => void): boolean {
  if (typeof document === "undefined" || !(photo instanceof HTMLElement)) return false;
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  const start = (document as Document & { startViewTransition?: StartViewTransition }).startViewTransition;
  if (!start || matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  e.preventDefault();
  photo.style.viewTransitionName = "place-photo";
  arriving = true;
  const t = start.call(document, () => {
    go();
    // Wait for the header to draw, but never hold the screen still for long.
    return new Promise<void>((resolve) => {
      drawn = resolve;
      setTimeout(resolve, 450);
    });
  });
  t.finished
    .catch(() => {})
    .finally(() => {
      photo.style.viewTransitionName = "";
      drawn = null;
    });
  return true;
}

/** The place page's header is on screen. */
export function placePhotoDrawn() {
  drawn?.();
  drawn = null;
}

/** True once, for the place page a card's transition opened: it skips its own opening animation. */
export function takeArrival(): boolean {
  const was = arriving;
  arriving = false;
  return was;
}
