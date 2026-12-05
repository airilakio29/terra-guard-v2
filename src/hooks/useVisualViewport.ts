import { useEffect, useState, useRef } from 'react';

export interface VisualViewportState {
  viewportHeight: number;
  isKeyboardOpen: boolean;
}

const KEYBOARD_DELTA_THRESHOLD = 140;

/**
 * Syncs the app shell strictly to window.visualViewport on iOS Safari, Android Chrome,
 * and Android Google App WebView:
 * - Updates --vvh (visible viewport height) and --vvt (visualViewport.offsetTop)
 * - Immediately neutralizes browser document pan/scroll while the 3-row app shell is active
 * - Prevents header detachment, horizontal shift, and bottom-bar jumping when typing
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
      // Only lock document scroll when the authenticated 3-row app shell is active
      if (!document.documentElement.classList.contains('app-shell-locked')) return;
      if (resetRaf !== null) cancelAnimationFrame(resetRaf);
      resetRaf = requestAnimationFrame(() => {
        if (window.scrollX !== 0 || window.scrollY !== 0) {
          window.scrollTo(0, 0);
        }
        if (document.documentElement.scrollTop !== 0) {
          document.documentElement.scrollTop = 0;
        }
        if (document.body.scrollTop !== 0) {
          document.body.scrollTop = 0;
        }
      });
    };

    const syncViewport = () => {
      const currentHeight = vv ? Math.round(vv.height) : window.innerHeight;
      const offsetTop = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;
      const layoutHeight = window.innerHeight;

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

      document.documentElement.style.setProperty('--vvh', `${currentHeight}px`);
      document.documentElement.style.setProperty('--vvt', `${offsetTop}px`);

      if (isKeyboardOpen || offsetTop > 0 || (vv && vv.offsetLeft > 0)) {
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
      window.setTimeout(syncViewport, 60);
      window.setTimeout(syncViewport, 240);
    };

    syncViewport();

    vv?.addEventListener('resize', syncViewport);
    vv?.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);
    window.addEventListener('scroll', resetWindowScroll, { passive: true });
    window.addEventListener('orientationchange', handleOrientation);
    document.addEventListener('focusin', handleFocusChange);
    document.addEventListener('focusout', handleFocusChange);

    return () => {
      if (resetRaf !== null) cancelAnimationFrame(resetRaf);
      vv?.removeEventListener('resize', syncViewport);
      vv?.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('scroll', resetWindowScroll);
      window.removeEventListener('orientationchange', handleOrientation);
      document.removeEventListener('focusin', handleFocusChange);
      document.removeEventListener('focusout', handleFocusChange);
    };
  }, []);

  return state;
}
