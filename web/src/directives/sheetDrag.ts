import type { Directive } from 'vue';

/**
 * Drag-to-dismiss for bottom sheets.
 *
 * Vant's popup has no gesture support, so this directive adds it: dragging
 * downward from the sheet header (or the grabber) moves the sheet with the
 * finger and closes it past a distance / velocity threshold.
 *
 * The directive is applied to the sheet's content element (Vant's popup root is
 * a fragment, so a directive on `<van-popup>` would never run); it finds the
 * enclosing `.van-popup` and moves that.
 *
 * Usage: `<div class="sheet" v-sheet-drag="() => (show = false)">`.
 */
type CloseHandler = () => void;

/** Height of the header / grabber zone where a drag may start. */
const START_ZONE = 96;
/** Distance (px) past which the sheet closes on release. */
const CLOSE_DISTANCE = 96;
/** Velocity (px per ms) past which the sheet closes regardless of distance. */
const CLOSE_VELOCITY = 0.55;
const CLOSE_DURATION = 200;

const INTERACTIVE = 'button, a, input, textarea, select, [role="button"], .van-field';

/** Release inside the header zone: does this drag close the sheet? */
export function shouldCloseSheet(dy: number, velocity: number): boolean {
  return dy > CLOSE_DISTANCE || velocity > CLOSE_VELOCITY;
}

/** Is the touch close enough to the sheet top to start a drag? */
export function canStartDrag(offsetY: number): boolean {
  return offsetY <= START_ZONE;
}

interface DragState {
  startY: number;
  startTime: number;
  dy: number;
  moved: boolean;
}

const cleanups = new WeakMap<HTMLElement, () => void>();

export const vSheetDrag: Directive<HTMLElement, CloseHandler | undefined> = {
  mounted(el, binding) {
    const sheet = el.closest<HTMLElement>('.van-popup') ?? el;
    let state: DragState | null = null;
    let closeTimer = 0;

    const reset = (): void => {
      sheet.style.transition = '';
      sheet.style.transform = '';
    };

    const onStart = (event: TouchEvent): void => {
      if (event.touches.length !== 1 || closeTimer) return;
      const target = event.target as HTMLElement | null;
      if (target && target.closest(INTERACTIVE)) return;
      const y = event.touches[0].clientY;
      const offsetY = y - sheet.getBoundingClientRect().top;
      if (!canStartDrag(offsetY)) return;
      state = { startY: y, startTime: performance.now(), dy: 0, moved: false };
      sheet.style.transition = 'none';
    };

    const onMove = (event: TouchEvent): void => {
      if (!state) return;
      const dy = event.touches[0].clientY - state.startY;
      if (dy <= 0) {
        state.dy = 0;
        state.moved = false;
        sheet.style.transform = '';
        return;
      }
      state.dy = dy;
      state.moved = true;
      if (event.cancelable) {
        event.preventDefault();
      }
      sheet.style.transform = `translate3d(0, ${dy}px, 0)`;
    };

    const onEnd = (): void => {
      if (!state) return;
      const { dy, startTime, moved } = state;
      state = null;
      if (!moved) {
        reset();
        return;
      }
      const velocity = dy / Math.max(performance.now() - startTime, 1);
      if (shouldCloseSheet(dy, velocity)) {
        const height = sheet.offsetHeight || 480;
        sheet.style.transition = `transform ${CLOSE_DURATION}ms cubic-bezier(0.2, 0, 0, 1)`;
        sheet.style.transform = `translate3d(0, ${height}px, 0)`;
        closeTimer = window.setTimeout(() => {
          // Keep the inline offset so Vant's leave transition starts from here,
          // then drop the inline styles once the popup has finished closing.
          sheet.style.transition = '';
          binding.value?.();
          closeTimer = window.setTimeout(() => {
            closeTimer = 0;
            reset();
          }, 360);
        }, CLOSE_DURATION);
      } else {
        reset();
      }
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);

    cleanups.set(el, () => {
      if (closeTimer) window.clearTimeout(closeTimer);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    });
  },
  unmounted(el) {
    cleanups.get(el)?.();
    cleanups.delete(el);
  },
};

export default vSheetDrag;