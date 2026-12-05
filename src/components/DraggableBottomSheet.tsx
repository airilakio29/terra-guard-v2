import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';

export type SheetSnapPoint = 'peek' | 'half' | 'expanded';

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

const FLICK_VELOCITY_THRESHOLD = 0.45; // px/ms
const RUBBER_BAND_FACTOR = 0.25;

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
  const rafRef = useRef<number | null>(null);

  // Dynamically compute the 3 snap heights from available map viewport height
  const snapHeights = useMemo(() => {
    const safeViewport = Math.max(360, containerHeight || 560);
    const expanded = Math.min(480, Math.max(310, Math.round(safeViewport * 0.68)));
    const half = Math.min(expanded - 60, Math.max(210, 226));
    const peek = 104;
    return { peek, half, expanded };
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

  // Sync liveHeight whenever snap or containerHeight changes while not dragging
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
    else if (snap === 'half') onSnapChange('expanded');
    else onSnapChange('half');
  }, [snap, onSnapChange]);

  const applyRubberBand = useCallback(
    (raw: number) => {
      if (raw > snapHeights.expanded) {
        return snapHeights.expanded + (raw - snapHeights.expanded) * RUBBER_BAND_FACTOR;
      }
      if (raw < snapHeights.peek) {
        return Math.max(78, snapHeights.peek - (snapHeights.peek - raw) * RUBBER_BAND_FACTOR);
      }
      return raw;
    },
    [snapHeights]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Allow interactive buttons (like chevron toggle) inside header to work normally
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input')) {
      return;
    }

    const startedOnHandle = Boolean(target?.closest('.draggable-sheet__handle-hit'));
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
      const instantVy = (e.clientY - d.lastY) / dt; // px/ms: negative = flick UP, positive = flick DOWN
      d.velocityY = d.velocityY * 0.35 + instantVy * 0.65;
    }
    d.lastY = e.clientY;
    d.lastTime = now;

    // Dragging UP (negative dyTotal) increases height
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
    let nextSnap: SheetSnapPoint = snap;

    if (vy < -FLICK_VELOCITY_THRESHOLD) {
      // Fast upward flick -> step up one snap state
      nextSnap = snap === 'peek' ? 'half' : 'expanded';
    } else if (vy > FLICK_VELOCITY_THRESHOLD) {
      // Fast downward flick -> step down one snap state
      nextSnap = snap === 'expanded' ? 'half' : 'peek';
    } else {
      // Slow release -> snap to closest of the 3 snap heights
      const candidates: { id: SheetSnapPoint; dist: number }[] = [
        { id: 'peek', dist: Math.abs(h - snapHeights.peek) },
        { id: 'half', dist: Math.abs(h - snapHeights.half) },
        { id: 'expanded', dist: Math.abs(h - snapHeights.expanded) }
      ];
      candidates.sort((a, b) => a.dist - b.dist);
      nextSnap = candidates[0].id;
    }

    const resolvedHeight = snapHeights[nextSnap];
    setLiveHeight(resolvedHeight);
    onHeightChange?.(resolvedHeight);
    onSnapChange(nextSnap);
  };

  const showActions = liveHeight > snapHeights.peek + 28 || snap !== 'peek';
  const showDetails = liveHeight > snapHeights.half + 24 || snap === 'expanded';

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
        onPointerDown={handlePointerDown}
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

      {/* Independently Scrollable Details Body (Visible in Expanded State) */}
      {showDetails && (
        <div className="draggable-sheet__details">
          {details}
        </div>
      )}

      {/* Pinned Primary Action Footer (Visible in Half & Expanded, Cleared Above SOS Button) */}
      {showActions && (
        <div className="draggable-sheet__actions">
          {actions}
        </div>
      )}
    </section>
  );
};
