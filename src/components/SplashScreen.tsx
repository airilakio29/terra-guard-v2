import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Logo } from './Logo';
import { useAuth } from '../context/AuthContext';

export interface SplashScreenProps {
  /** Triggered the moment the splash starts fading out so underlying screen can be safely revealed */
  onStartExit?: () => void;
  /** Triggered when the fade-out completes to unmount splash completely from DOM */
  onFinish: () => void;
  /** Language override for accessibility announcements */
  language?: 'en' | 'bm';
}

const BOOT_STAGES = {
  en: [
    'Locking GPS telemetry...',
    'Syncing DOE APIMS & Perak shelters...',
    'Safety systems ready',
  ],
  bm: [
    'Mengunci telemetri GPS...',
    'Menyegerak JAS APIMS & PPS Perak...',
    'Sistem keselamatan sedia',
  ],
} as const;

/**
 * Terra Guard V2 Cinematic Radar & Telemetry Splash Screen
 *
 * Crisp ~1.6s initialization sequence:
 * - Deep obsidian radial canvas with subtle inline SVG topographic contours
 * - Centered Terra Guard emblem framed by 3 concentric radar rings, rotating sweep, and expanding ping
 * - Cycling monospace telemetry boot stages & glowing amber-to-crimson progress bar
 * - Smooth 280ms fade-out revealing the underlying screen with zero flash
 */
export const SplashScreen: React.FC<SplashScreenProps> = ({
  onStartExit,
  onFinish,
  language = 'en',
}) => {
  const { loading: authLoading } = useAuth();
  const [isExiting, setIsExiting] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);

  const onStartExitRef = useRef(onStartExit);
  const onFinishRef = useRef(onFinish);
  const isExitingRef = useRef(false);
  const hasFinishedRef = useRef(false);

  useEffect(() => {
    onStartExitRef.current = onStartExit;
  }, [onStartExit]);

  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  const handleComplete = useCallback(() => {
    if (hasFinishedRef.current) return;
    hasFinishedRef.current = true;
    onFinishRef.current();
  }, []);

  const triggerExit = useCallback(() => {
    if (isExitingRef.current) return;
    isExitingRef.current = true;
    setIsExiting(true);
    if (onStartExitRef.current) {
      onStartExitRef.current();
    }

    // Safety fallback: ensure unmount occurs even if animationend event doesn't fire
    window.setTimeout(() => {
      handleComplete();
    }, 300);
  }, [handleComplete]);

  // Step smoothly through 3 crisp boot telemetry stages
  useEffect(() => {
    const t1 = window.setTimeout(() => setStageIndex(1), 500);
    const t2 = window.setTimeout(() => setStageIndex(2), 1080);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  useEffect(() => {
    const MIN_DURATION_MS = 1600;
    const MAX_DURATION_MS = 3800;
    const startTime = performance.now();

    const checkTimer = window.setInterval(() => {
      const elapsed = performance.now() - startTime;
      if (!authLoading && elapsed >= MIN_DURATION_MS) {
        window.clearInterval(checkTimer);
        triggerExit();
      }
    }, 50);

    const maxTimer = window.setTimeout(() => {
      window.clearInterval(checkTimer);
      triggerExit();
    }, MAX_DURATION_MS);

    return () => {
      window.clearInterval(checkTimer);
      window.clearTimeout(maxTimer);
    };
  }, [authLoading, triggerExit]);

  const stages = BOOT_STAGES[language];
  const activeStatus = stages[stageIndex] ?? stages[0];
  const progressPct = stageIndex === 0 ? 32 : stageIndex === 1 ? 74 : 100;

  return (
    <div
      className={`splash-screen ${isExiting ? 'splash-screen--fade-out' : ''}`}
      role="status"
      aria-live="polite"
      aria-label={language === 'bm' ? 'Memuatkan Terra Guard' : 'Loading Terra Guard'}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && isExiting) {
          handleComplete();
        }
      }}
    >
      {/* Ultra-subtle inline SVG topographic contour lines */}
      <svg
        className="splash-topo-bg"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <g fill="none" stroke="currentColor" strokeWidth="1.2">
          <path d="M-80 180 C 160 90, 340 240, 620 150 C 900 60, 1140 220, 1520 120" />
          <path d="M-60 260 C 200 170, 390 310, 670 230 C 940 150, 1170 290, 1510 210" />
          <path d="M-90 350 C 180 280, 420 400, 700 320 C 980 240, 1210 370, 1530 295" />
          <path d="M-70 460 C 210 390, 450 510, 740 435 C 1020 360, 1220 480, 1520 410" />
          <path d="M-80 580 C 190 510, 460 630, 760 545 C 1060 460, 1250 595, 1540 520" />
          <path d="M-60 700 C 220 620, 490 740, 790 660 C 1080 580, 1270 715, 1520 640" />
          <path d="M-40 820 C 250 745, 530 845, 830 775 C 1110 710, 1290 820, 1520 760" />
          <ellipse cx="260" cy="240" rx="180" ry="95" />
          <ellipse cx="260" cy="240" rx="115" ry="58" />
          <ellipse cx="1180" cy="650" rx="220" ry="110" />
          <ellipse cx="1180" cy="650" rx="135" ry="64" />
        </g>
      </svg>

      {/* Perak tri-color micro hairline across top edge */}
      <div className="splash-top-hairline" aria-hidden="true" />

      <div className="splash-center">
        {/* Animated Radar Shield Centerpiece */}
        <div className="splash-radar-stage">
          <div className="splash-radar-ring splash-radar-ring--outer" aria-hidden="true" />
          <div className="splash-radar-ring splash-radar-ring--mid" aria-hidden="true" />
          <div className="splash-radar-ring splash-radar-ring--inner" aria-hidden="true" />
          <div className="splash-radar-sweep" aria-hidden="true" />
          <div className="splash-radar-ping" aria-hidden="true" />
          <div className="splash-ambient-glow" aria-hidden="true" />

          <div className="splash-logo-wrap">
            <Logo
              size={156}
              variant="splash"
              withGlow
              withBadge={false}
              className="splash-main-logo"
              language={language}
            />
          </div>
        </div>

        {/* Clean tracked uppercase subtitle */}
        <div className="splash-subtitle-track">
          PERAK CITIZEN DISASTER COMPANION
        </div>

        {/* Live-feeling cycling monospace boot telemetry line */}
        <div className="splash-boot-status tabular-mono" key={stageIndex}>
          <span className={`splash-boot-dot ${stageIndex === 2 ? 'splash-boot-dot--ready' : ''}`} />
          <span>{activeStatus}</span>
        </div>

        {/* Sleek glowing gradient progress bar (4px x 192px) */}
        <div
          className="splash-loader-track"
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={language === 'bm' ? 'Memuatkan' : 'Loading'}
        >
          <div
            className="splash-loader-bar"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <span className="sr-only">
          {language === 'bm' ? 'Memuatkan Terra Guard...' : 'Loading Terra Guard...'}
        </span>
      </div>

      {/* Subtle civic network footer badge */}
      <div className="splash-footer-badge">
        Perak Sejahtera • Live Civic Safety Network
      </div>
    </div>
  );
};

export default SplashScreen;
