import { useEffect, useState, useRef } from 'react';

export interface VisualViewportState {
  viewportHeight: number;
  isKeyboardOpen: boolean;
}

const KEYBOARD_DELTA_THRESHOLD = 150;

/**
 * Syncs the app shell height to window.visualViewport on iOS Safari & Android Chrome
 * so opening the virtual keyboard never pushes the top app bar behind the Dynamic Island
 * and allows hiding bottom navigation while typing (WhatsApp / Instagram feel).
 */
export function useVisualViewport(): VisualViewportState {
  const baselineHeightRef = useRef<number>(
    typeof window !== 'undefined' ? window.visualViewport?.height || window.innerHeight : 844
  );

  const [state, setState] = useState<VisualViewportState>(() => ({
    viewportHeight:
      typeof window !== 'undefined' ? window.visualViewport?.height || window.innerHeight : 844,
    isKeyboardOpen: false
  }));

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    let resetRaf: number | null = null;

    const resetWindowScroll = () => {
      if (resetRaf !== null) cancelAnimationFrame(resetRaf);
      resetRaf = requestAnimationFrame(() => {
        if (window.scrollX !== 0 || window.scrollY !== 0) {
          window.scrollTo(0, 0);
        }
      });
    };

    const syncViewport = () => {
      const currentHeight = vv ? Math.round(vv.height) : window.innerHeight;
      const layoutHeight = window.innerHeight;

      // Update max baseline height when not shrunk by keyboard (handles orientation changes)
      if (currentHeight >= baselineHeightRef.current - 20) {
        baselineHeightRef.current = Math.max(currentHeight, layoutHeight);
      }

      const deltaFromWindow = layoutHeight - currentHeight;
      const deltaFromBaseline = baselineHeightRef.current - currentHeight;
      const activeTag = document.activeElement?.tagName;
      const hasInputFocus =
        activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

      const isKeyboardOpen =
        deltaFromWindow > KEYBOARD_DELTA_THRESHOLD ||
        (hasInputFocus && deltaFromBaseline > KEYBOARD_DELTA_THRESHOLD);

      // Keep CSS variable --vvh in sync for crisp mobile height locking
      document.documentElement.style.setProperty('--vvh', `${currentHeight}px`);

      if (isKeyboardOpen || (vv && (vv.offsetTop > 0 || vv.offsetLeft > 0))) {
        resetWindowScroll();
      }

      setState(prev => {
        if (prev.viewportHeight === currentHeight && prev.isKeyboardOpen === isKeyboardOpen) {
          return prev;
        }
        return { viewportHeight: currentHeight, isKeyboardOpen };
      });
    };

    const handleOrientation = () => {
      window.setTimeout(() => {
        baselineHeightRef.current = window.visualViewport?.height || window.innerHeight;
        syncViewport();
      }, 250);
    };

    const handleFocusChange = () => {
      resetWindowScroll();
      window.setTimeout(syncViewport, 80);
      window.setTimeout(syncViewport, 280);
    };

    syncViewport();

    vv?.addEventListener('resize', syncViewport);
    vv?.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', handleOrientation);
    document.addEventListener('focusin', handleFocusChange);
    document.addEventListener('focusout', handleFocusChange);

    return () => {
      if (resetRaf !== null) cancelAnimationFrame(resetRaf);
      vv?.removeEventListener('resize', syncViewport);
      vv?.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', handleOrientation);
      document.removeEventListener('focusin', handleFocusChange);
      document.removeEventListener('focusout', handleFocusChange);
    };
  }, []);

  return state;
}
