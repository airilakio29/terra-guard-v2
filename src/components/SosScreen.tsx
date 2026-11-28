import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Phone,
  Check,
  Copy,
  CheckCheck,
  ShieldAlert,
  PackageCheck,
  Flame,
  LifeBuoy,
  HeartHandshake,
  Cross,
  MapPin,
  Radio,
  Siren,
  Navigation,
  X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePwa } from '../context/PwaContext';
import { EMERGENCY_CONTACTS, OFFLINE_CHECKLIST_ITEMS } from '../data/scenarios';
import type { EmergencyContact } from '../types';

const HOLD_DURATION_MS = 3000;

export const SosScreen: React.FC = () => {
  const {
    language,
    checklist,
    toggleChecklistItem,
    currentScenario,
    isGpsLocked,
    locateMe,
    locating,
    t
  } = useApp();

  const { setIsSosActive } = usePwa();

  const bm = language === 'bm';
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [coordsCopied, setCoordsCopied] = useState(false);

  // ─── Tactile 3-Second Hold-to-Trigger SOS State ─────────────────────────────
  const [isHolding, setIsHolding] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0); // 0..100
  const [sosTriggered, setSosTriggered] = useState(false);
  const holdStartRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastSecTickRef = useRef<number>(3);

  // Suppress non-critical service worker update prompts during active SOS emergencies
  useEffect(() => {
    setIsSosActive(sosTriggered || isHolding);
    return () => {
      setIsSosActive(false);
    };
  }, [sosTriggered, isHolding, setIsSosActive]);

  const totalItems = OFFLINE_CHECKLIST_ITEMS.length;
  const checkedCount = OFFLINE_CHECKLIST_ITEMS.filter(item => checklist[item.id]).length;
  const progressPercent = Math.round((checkedCount / totalItems) * 100);

  const stopHoldAnimation = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const startHold = () => {
    if (sosTriggered || isHolding) return;
    setIsHolding(true);
    holdStartRef.current = performance.now();
    lastSecTickRef.current = 3;

    try {
      navigator.vibrate?.(50);
    } catch {
      // ignore
    }

    const tick = (now: number) => {
      if (holdStartRef.current === null) return;
      const elapsed = now - holdStartRef.current;
      const pct = Math.min(100, (elapsed / HOLD_DURATION_MS) * 100);
      setHoldProgress(pct);

      const secLeft = Math.max(1, Math.ceil((HOLD_DURATION_MS - elapsed) / 1000));
      if (secLeft !== lastSecTickRef.current && pct < 100) {
        lastSecTickRef.current = secLeft;
        try {
          navigator.vibrate?.(50);
        } catch {
          // ignore
        }
      }

      if (pct >= 100) {
        setIsHolding(false);
        setSosTriggered(true);
        holdStartRef.current = null;
        try {
          navigator.vibrate?.([100, 50, 200]);
        } catch {
          // ignore
        }
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  const endHold = useCallback(() => {
    stopHoldAnimation();
    setIsHolding(false);
    holdStartRef.current = null;
    if (!sosTriggered) {
      setHoldProgress(0);
    }
  }, [sosTriggered, stopHoldAnimation]);

  const resetSos = () => {
    stopHoldAnimation();
    setSosTriggered(false);
    setHoldProgress(0);
    setIsHolding(false);
  };

  useEffect(() => {
    return () => stopHoldAnimation();
  }, [stopHoldAnimation]);

  const handleCopy = (id: string, number: string) => {
    navigator.clipboard.writeText(number);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const formattedCoords = `${currentScenario.lat.toFixed(5)}°N, ${currentScenario.lon.toFixed(5)}°E`;

  const handleCopyCoords = () => {
    const payload = `${currentScenario.locationName} (${formattedCoords})`;
    navigator.clipboard.writeText(payload);
    setCoordsCopied(true);
    setTimeout(() => setCoordsCopied(false), 2200);
  };

  const getAgencyIcon = (iconType: EmergencyContact['iconType']) => {
    switch (iconType) {
      case 'police':
        return <ShieldAlert size={18} />;
      case 'fire':
        return <Flame size={18} />;
      case 'civil':
        return <LifeBuoy size={18} />;
      case 'welfare':
        return <HeartHandshake size={18} />;
      case 'crescent':
        return <Cross size={18} />;
      default:
        return <Phone size={18} />;
    }
  };

  const countdownStep = Math.max(1, Math.ceil(((100 - holdProgress) / 100) * 3));
  const countdownText = `${countdownStep}...`;
  const ringRadius = 58;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = ringCircumference - (holdProgress / 100) * ringCircumference;

  return (
    <div className="screen-scroll-container">
      {/* ─── 1. 3-SECOND HOLD-TO-TRIGGER SOS MODULE ──────────────────────────── */}
      <div className={`sos-tactical-hero ${sosTriggered ? 'sos-tactical-hero--triggered' : ''}`}>
        <div className="sos-tactical-hero__top">
          <div className="tactical-badge tactical-badge--danger">
            <span className="hero-live-ping" />
            <span>{t.emergencyDispatch}</span>
          </div>
          <span className="tabular-mono sos-tactical-hero__code">MERS 999</span>
        </div>

        <div className="sos-hold-stage">
          <div className="sos-hold-ring-wrapper">
            {isHolding && (
              <>
                <div className="sos-sonar-wave sos-sonar-wave--1" />
                <div className="sos-sonar-wave sos-sonar-wave--2" />
              </>
            )}

            <svg className="sos-hold-svg" width="144" height="144" viewBox="0 0 144 144">
              <circle
                cx="72"
                cy="72"
                r={ringRadius}
                fill="none"
                stroke="var(--danger-border)"
                strokeWidth="7"
                opacity="0.45"
              />
              <circle
                cx="72"
                cy="72"
                r={ringRadius}
                fill="none"
                stroke="var(--danger-accent)"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={strokeDashoffset}
                transform="rotate(-90 72 72)"
                style={{ transition: isHolding ? 'none' : 'stroke-dashoffset 250ms ease-out' }}
              />
            </svg>

            <button
              type="button"
              className={`sos-hold-trigger-btn ${isHolding ? 'is-holding' : ''}`}
              onPointerDown={e => {
                e.preventDefault();
                startHold();
              }}
              onPointerUp={endHold}
              onPointerLeave={endHold}
              onPointerCancel={endHold}
              onKeyDown={e => {
                if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
                  e.preventDefault();
                  startHold();
                }
              }}
              onKeyUp={e => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  endHold();
                }
              }}
              aria-label={bm ? 'Tekan dan tahan 3 saat untuk aktifkan SOS' : 'Press and hold 3 seconds to activate SOS'}
            >
              <Siren size={28} />
              <span className="sos-hold-trigger-btn__label">
                {isHolding ? countdownText : 'SOS'}
              </span>
              <span className="sos-hold-trigger-btn__sub">
                {isHolding
                  ? (bm ? 'TAHAN…' : 'HOLDING…')
                  : (bm ? 'TAHAN 3S' : 'HOLD 3S')}
              </span>
            </button>
          </div>

          <div className="sos-hold-instructions">
            <div className="sos-hold-instructions__title">
              {isHolding
                ? (bm ? `Teruskan menahan (${countdownText})` : `Keep holding (${countdownText})`)
                : (bm ? 'Tekan & Tahan 3 Saat untuk Penghantaran SOS' : 'Press & Hold 3 Seconds for SOS Dispatch')}
            </div>
            <div className="sos-hold-instructions__desc">
              {bm
                ? 'Kunci keselamatan 3 saat mengelakkan panggilan tidak sengaja semasa hujan atau pemindahan.'
                : '3-second hold prevents accidental dials while moving or during heavy rain.'}
            </div>
          </div>
        </div>

        {/* Live Telemetry Coordinates Readout Strip (No nested border) */}
        <div className="sos-telemetry-bar">
          <div className="sos-telemetry-bar__left">
            <div className="sos-telemetry-bar__label">
              <MapPin size={12} color="var(--brand-primary)" />
              <span>{bm ? 'KOORDINAT GPS ANDA' : 'LOCKED GPS COORDINATES'}</span>
              <span className="sos-telemetry-bar__tag">
                <Radio size={10} />
                {isGpsLocked ? (bm ? 'GPS Tepat' : 'GPS Locked') : (bm ? 'Lalai' : 'Default')}
              </span>
            </div>
            <div className="tabular-mono sos-telemetry-bar__coords">
              {currentScenario.locationName} • {formattedCoords}
            </div>
          </div>

          <div className="sos-telemetry-bar__actions">
            {!isGpsLocked && (
              <button
                type="button"
                className="sos-coord-btn"
                onClick={locateMe}
                disabled={locating}
                title={bm ? 'Kunci GPS sebenar' : 'Lock live GPS'}
              >
                <Navigation size={13} />
                <span>{locating ? '…' : 'GPS'}</span>
              </button>
            )}
            <button
              type="button"
              className="sos-coord-btn"
              onClick={handleCopyCoords}
              title={bm ? 'Salin koordinat GPS' : 'Copy GPS coordinates'}
            >
              {coordsCopied ? <CheckCheck size={13} color="var(--safe-accent)" /> : <Copy size={13} />}
              <span>{coordsCopied ? (bm ? 'Disalin' : 'Copied') : (bm ? 'Salin' : 'Copy')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ─── DISPATCH CONFIRMATION MODAL (Triggered after 3-second hold) ─────── */}
      {sosTriggered && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sos-dispatch-modal-title"
          onClick={resetSos}
        >
          <div
            className="modal-dialog sos-dispatch-modal"
            onClick={e => e.stopPropagation()}
          >
            <div className="sos-dispatch-modal__header">
              <div className="sos-dispatch-modal__icon">
                <Siren size={24} />
              </div>
              <button
                type="button"
                className="sos-dispatch-modal__close"
                onClick={resetSos}
                aria-label={t.cancel}
              >
                <X size={18} />
              </button>
            </div>

            <h2 id="sos-dispatch-modal-title" className="sos-dispatch-modal__title">
              {bm ? 'Sahkan Penghantaran Kecemasan' : 'Emergency Dispatch Ready'}
            </h2>
            <p className="sos-dispatch-modal__desc">
              {bm
                ? 'Kunci keselamatan 3 saat dibuka. Berikan koordinat GPS terkunci ini kepada operator kecemasan:'
                : '3-second safety lock released. Share your locked GPS coordinates below with the emergency operator:'}
            </p>

            <div className="sos-dispatch-modal__coords-box">
              <div className="sos-dispatch-modal__coords-label">
                <MapPin size={13} color="var(--danger-accent)" />
                <span>{currentScenario.locationName} ({currentScenario.locationArea})</span>
              </div>
              <div className="tabular-mono sos-dispatch-modal__coords-value">
                {formattedCoords}
              </div>
              <button
                type="button"
                className="sos-coord-btn"
                onClick={handleCopyCoords}
                style={{ marginTop: '6px' }}
              >
                {coordsCopied ? <CheckCheck size={13} color="var(--safe-accent)" /> : <Copy size={13} />}
                <span>{coordsCopied ? (bm ? 'Koordinat Disalin!' : 'Coordinates Copied!') : (bm ? 'Salin Koordinat' : 'Copy Coordinates')}</span>
              </button>
            </div>

            <div className="sos-dispatch-modal__actions">
              <a href="tel:999" className="sos-primary-dial-btn tabular-mono">
                <Phone size={18} />
                <span>{bm ? 'PANGGIL MERS 999 SEKARANG' : 'CALL MERS 999 NOW'}</span>
              </a>
              <a href="tel:994" className="sos-secondary-dial-btn tabular-mono">
                <Flame size={16} />
                <span>{bm ? 'PANGGIL BOMBA (994)' : 'CALL FIRE & RESCUE (994)'}</span>
              </a>
              <button
                type="button"
                className="sos-cancel-modal-btn"
                onClick={resetSos}
              >
                {bm ? 'Batal & Kembali' : 'Cancel Dispatch'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── 2. Direct Emergency Hotlines Directory (MERS 999, Bomba, APM, JKM, PBSM) ─ */}
      <div className="section-card">
        <div className="tactical-section-header">
          <div className="section-title" style={{ color: 'var(--danger-accent)', marginBottom: 0 }}>
            <ShieldAlert size={17} />
            <span>{t.hotlinesTitle}</span>
          </div>
        </div>
        <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginBottom: '12px' }}>
          {t.hotlinesSubtitle}
        </p>

        <div className="hotlines-list">
          {EMERGENCY_CONTACTS.map(c => {
            const isMers999 = c.id === 'mers-999';
            return (
              <div
                key={c.id}
                className={`hotline-card ${isMers999 ? 'hotline-card--mers' : ''}`}
              >
                <div className="hotline-card__left">
                  <div className={`hotline-agency-icon ${isMers999 ? 'hotline-agency-icon--primary' : ''}`}>
                    {getAgencyIcon(c.iconType)}
                  </div>
                  <div className="hotline-info">
                    <span className="hotline-title">
                      {bm ? c.titleBm : c.titleEn}
                    </span>
                    <span className="hotline-desc">
                      {bm ? c.descriptionBm : c.descriptionEn}
                    </span>
                    <span className="tabular-mono hotline-number">
                      {c.number}
                    </span>
                  </div>
                </div>

                <div className="hotline-card__actions">
                  <button
                    type="button"
                    onClick={() => handleCopy(c.id, c.number)}
                    title={t.copyNumber}
                    aria-label={t.copyNumber}
                    className="hotline-copy-btn"
                  >
                    {copiedId === c.id ? (
                      <CheckCheck size={15} color="var(--safe-accent)" />
                    ) : (
                      <Copy size={15} color="var(--text-secondary)" />
                    )}
                  </button>

                  <a
                    href={`tel:${c.number.replace(/\s+/g, '')}`}
                    className="hotline-call-btn tabular-mono"
                  >
                    <Phone size={14} />
                    <span>{bm ? 'Panggil' : 'Call'}</span>
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ─── 3. 72-Hour Evacuation Survival Kit (100% Offline) ───────────────── */}
      <div className="section-card">
        <div className="tactical-section-header" style={{ marginBottom: '4px' }}>
          <div className="section-title" style={{ marginBottom: 0 }}>
            <PackageCheck size={17} color="var(--brand-primary)" />
            <span>{t.offlineKitTitle}</span>
          </div>
          <span className="tabular-mono" style={{ fontSize: '12px', fontWeight: 700, color: 'var(--brand-primary)' }}>
            {checkedCount}/{totalItems} ({progressPercent}%)
          </span>
        </div>

        <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginBottom: '10px' }}>
          {t.offlineKitSubtitle}
        </p>

        {/* Progress bar */}
        <div className="capacity-bar-container" style={{ marginBottom: '14px' }}>
          <div
            className="capacity-bar-fill"
            style={{
              width: `${progressPercent}%`,
              background: progressPercent === 100 ? 'var(--safe-accent)' : 'var(--brand-primary)'
            }}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {OFFLINE_CHECKLIST_ITEMS.map(item => {
            const isChecked = !!checklist[item.id];
            return (
              <div
                key={item.id}
                className={`checklist-card ${isChecked ? 'checked' : ''}`}
                onClick={() => toggleChecklistItem(item.id)}
                role="checkbox"
                aria-checked={isChecked}
                tabIndex={0}
                onKeyDown={e => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    toggleChecklistItem(item.id);
                  }
                }}
              >
                <div className="checkbox-custom">
                  {isChecked && <Check size={14} className="checkbox-check-icon" />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="checklist-title">
                    {bm ? item.titleBm : item.titleEn}
                  </div>
                  <div className="checklist-subtitle">
                    {bm ? item.subtitleBm : item.subtitleEn}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
