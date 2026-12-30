import type { MouseEvent as ReactMouseEvent, TouchEvent as ReactTouchEvent } from 'react';

export interface LongPressHandlers {
  onTouchStart: (e: ReactTouchEvent) => void;
  onTouchMove: (e: ReactTouchEvent) => void;
  onTouchEnd: () => void;
  onTouchCancel: () => void;
  onClickCapture: (e: ReactMouseEvent) => void;
}

const MOVE_TOLERANCE_PX = 10;
const SUPPRESS_CLICK_MS = 450;

/**
 * Creates lightweight touch long-press handlers for mobile devices.
 * Suppresses the synthetic click emitted after a triggered long press so links
 * and collapse buttons do not activate underneath the context menu.
 */
export function createLongPressHandlers(
  onTrigger: (x: number, y: number) => void,
  delayMs = 480
): LongPressHandlers {
  let timer = 0;
  let startX = 0;
  let startY = 0;
  let suppressUntil = 0;

  const clear = () => {
    if (timer) {
      window.clearTimeout(timer);
      timer = 0;
    }
  };

  return {
    onTouchStart(e) {
      clear();
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      timer = window.setTimeout(() => {
        timer = 0;
        suppressUntil = Date.now() + SUPPRESS_CLICK_MS;
        try {
          navigator.vibrate?.(12);
        } catch {
          // ignore unsupported vibration API
        }
        onTrigger(startX, startY);
      }, delayMs);
    },
    onTouchMove(e) {
      if (!timer) return;
      if (e.touches.length !== 1) {
        clear();
        return;
      }
      const touch = e.touches[0];
      if (
        Math.abs(touch.clientX - startX) > MOVE_TOLERANCE_PX ||
        Math.abs(touch.clientY - startY) > MOVE_TOLERANCE_PX
      ) {
        clear();
      }
    },
    onTouchEnd() {
      clear();
    },
    onTouchCancel() {
      clear();
    },
    onClickCapture(e) {
      if (Date.now() < suppressUntil) {
        e.preventDefault();
        e.stopPropagation();
        suppressUntil = 0;
      }
    },
  };
}
