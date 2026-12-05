import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';

export type SheetSnapPoint = 'peek' | 'half' | 'full';

interface DraggableBottomSheetProps {
  snap: SheetSnapPoint;
  onSnapChange: (next: SheetSnapPoint) => void;
  containerHeight: number;
  header: React.ReactNode;
  details: React.ReactNode;
  actions: React.ReactNode;
  ariaLabel?: string;
  onHeightChange?: (heightPx: number) => void;
}

const UPWARD_FLICK_THRESHOLD = -0.35; // px/ms (lowered so intentional upward flicks lock cleanly into full)
const DOWNWARD_FLICK_THRESHOLD = 0.42; // px/ms
const RUBBER_BAND_FACTOR = 0.22;

export const DraggableBottomSheet: React.FC<DraggableBottomSheetProps> = ({
  snap,
  onSnapChange,
  containerHeight,
  header,
  details,
  actions,
  ariaLabel = 'Shelter details sheet',
  onHeightChange
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  const detailsRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);

  // True 3-stage snap heights calculated dynamically from the Live Map viewport height H:
  // - peek: ~105px (compact map-exploration bar)
  // - half: ~42% of H (min 220px, max 300px)
  // - full: ~94% of H (reaches cleanly up to ~12px below the top toolbar/header and LOCKS there!)
  const snapHeights = useMemo(() => {
    const H = Math.max(380, containerHeight || 600);
    const full = Math.max(340, Math.min(H - 12, Math.round(H * 0.94)));
    const half = Math.min(full - 80, Math.max(220, Math.round(H * 0.42)));
    const peek = 105;
    return { peek, half, full, viewportH: H };
  }, [containerHeight]);

  const targetHeight = snapHeights[snap];
  const [isDragging, setIsDragging] = useState(false);
  const [liveHeight, setLiveHeight] = useState<number>(targetHeight);

  const dragRef = useRef({
    active: false,
    pointerId: -1,
    startY: 0,
    startHeight: targetHeight,
    currentHeight: targetHeight,
    lastY: 0,
    lastTime: 0,
    velocityY: 0,
    moved: false,
    startedOnHandle: false
  });

  useEffect(() => {
    if (!dragRef.current.active) {
      setLiveHeight(targetHeight);
      dragRef.current.currentHeight = targetHeight;
      onHeightChange?.(targetHeight);
    }
  }, [targetHeight, onHeightChange]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const cycleSnapOnTap = useCallback(() => {
    if (snap === 'peek') onSnapChange('half');
    else if (snap === 'half') onSnapChange('full');
    else onSnapChange('half');
  }, [snap, onSnapChange]);

  const applyRubberBand = useCallback(
    (raw: number) => {
      if (raw > snapHeights.full) {
        return Math.min(
          snapHeights.viewportH - 4,
          snapHeights.full + (raw - snapHeights.full) * RUBBER_BAND_FACTOR
        );
      }
      if (raw < snapHeights.peek) {
        return Math.max(76, snapHeights.peek - (snapHeights.peek - raw) * RUBBER_BAND_FACTOR);
      }
      return raw;
    },
    [snapHeights]
  );

  const startDrag = (e: React.PointerEvent<HTMLDivElement>, startedOnHandle: boolean) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const currentH = sheetRef.current?.getBoundingClientRect().height || targetHeight;
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startY: e.clientY,
      startHeight: currentH,
      currentHeight: currentH,
      lastY: e.clientY,
      lastTime: performance.now(),
      velocityY: 0,
      moved: false,
      startedOnHandle
    };
    setIsDragging(true);
  };

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input')) {
      return;
    }
    const startedOnHandle = Boolean(target?.closest('.draggable-sheet__handle-hit'));
    startDrag(e, startedOnHandle);
  };

  // When in 'full' mode and scrolled to top (scrollTop === 0), allow pulling downward seamlessly
  const detailsTouchStartYRef = useRef<number | null>(null);
  const handleDetailsPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (snap !== 'full') return;
    const scroller = detailsRef.current;
    if (!scroller || scroller.scrollTop > 2) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input')) return;
    detailsTouchStartYRef.current = e.clientY;
  };

  const handleDetailsPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.active) {
      handlePointerMove(e);
      return;
    }
    if (detailsTouchStartYRef.current === null) return;
    const scroller = detailsRef.current;
    const dy = e.clientY - detailsTouchStartYRef.current;
    // Only hijack into sheet drag if pulling DOWN while at the very top of scroll
    if (dy > 10 && (!scroller || scroller.scrollTop <= 1)) {
      detailsTouchStartYRef.current = null;
      startDrag(e, false);
    } else if (dy < -6) {
      // User is scrolling UP through details — yield to native inner scroll
      detailsTouchStartYRef.current = null;
    }
  };

  const handleDetailsPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    detailsTouchStartYRef.current = null;
    if (dragRef.current.active) {
      finishDrag(e);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;

    const now = performance.now();
    const dyTotal = e.clientY - d.startY;
    if (Math.abs(dyTotal) > 4) {
      d.moved = true;
    }

    const dt = now - d.lastTime;
    if (dt > 0) {
      const instantVy = (e.clientY - d.lastY) / dt; // negative = flick UP, positive = flick DOWN
      d.velocityY = d.velocityY * 0.3 + instantVy * 0.7;
    }
    d.lastY = e.clientY;
    d.lastTime = now;

    const nextHeight = applyRubberBand(d.startHeight - dyTotal);
    d.currentHeight = nextHeight;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
    }
    rafRef.current = requestAnimationFrame(() => {
      if (sheetRef.current) {
        sheetRef.current.style.height = `${nextHeight}px`;
      }
      setLiveHeight(nextHeight);
      onHeightChange?.(nextHeight);
    });
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }

    d.active = false;
    setIsDragging(false);

    if (!d.moved) {
      if (d.startedOnHandle) {
        cycleSnapOnTap();
      }
      return;
    }

    const vy = d.velocityY;
    const h = d.currentHeight;
    const lockFullThreshold = snapHeights.viewportH * 0.55;
    let nextSnap: SheetSnapPoint = snap;

    if (vy < UPWARD_FLICK_THRESHOLD) {
      // Upward flick -> step up cleanly (or straight to full if already past half)
      nextSnap = h >= snapHeights.half ? 'full' : snap === 'peek' ? 'half' : 'full';
    } else if (vy > DOWNWARD_FLICK_THRESHOLD) {
      // Downward flick -> step down cleanly
      nextSnap = snap === 'full' ? 'half' : 'peek';
    } else if (h >= lockFullThreshold) {
      // Dragged past 55% of viewport H -> LOCK cleanly into full (never drop back to half!)
      nextSnap = 'full';
    } else {
      // Below 55% of H -> snap to closest of peek or half
      const distPeek = Math.abs(h - snapHeights.peek);
      const distHalf = Math.abs(h - snapHeights.half);
      nextSnap = distPeek < distHalf ? 'peek' : 'half';
    }

    const resolvedHeight = snapHeights[nextSnap];
    setLiveHeight(resolvedHeight);
    onHeightChange?.(resolvedHeight);
    onSnapChange(nextSnap);
  };

  const showActions = liveHeight > snapHeights.peek + 28 || snap !== 'peek';
  const showDetails = liveHeight > snapHeights.half + 20 || snap === 'full';

  return (
    <section
      ref={sheetRef}
      className={`draggable-sheet draggable-sheet--${snap} ${isDragging ? 'draggable-sheet--dragging' : ''}`}
      style={{ height: `${isDragging ? liveHeight : targetHeight}px` }}
      aria-label={ariaLabel}
    >
      {/* Dedicated Touch-Locked Drag Zone (Handle + Sheet Header) */}
      <div
        className="draggable-sheet__drag-zone"
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        <div
          className="draggable-sheet__handle-hit"
          role="button"
          tabIndex={0}
          aria-label="Drag or tap to resize shelter sheet"
          onKeyDown={e => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              cycleSnapOnTap();
            }
          }}
        >
          <div className="draggable-sheet__handle-pill" />
        </div>
        {header}
      </div>

      {/* Independently Scrollable Details Body (Visible when dragging above half & locked in full) */}
      {showDetails && (
        <div
          ref={detailsRef}
          className="draggable-sheet__details"
          onPointerDown={handleDetailsPointerDown}
          onPointerMove={handleDetailsPointerMove}
          onPointerUp={handleDetailsPointerUp}
          onPointerCancel={handleDetailsPointerUp}
        >
          {details}
        </div>
      )}

      {/* Pinned Primary Action Footer (Visible in Half & Full, Cleared Above SOS Button) */}
      {showActions && (
        <div className="draggable-sheet__actions">
          {actions}
        </div>
      )}
    </section>
  );
};
