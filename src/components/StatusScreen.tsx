import React, { useState } from 'react';
import {
  MapPin,
  RotateCw,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  ArrowRight,
  ShieldCheck,
  PhoneCall,
  MessageSquareQuote,
  Flame,
  ChevronRight,
  Compass,
  LocateFixed,
  Wind,
  Search,
  ChevronDown,
  Navigation,
  X,
  Waves,
  Backpack,
  Car,
  Zap,
  Home
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LiveWeatherCard } from './LiveWeatherCard';

export const StatusScreen: React.FC = () => {
  const {
    language,
    currentScenario,
    isRefreshing,
    refreshFeeds,
    setActiveTab,
    setSelectedShelter,
    t,
    askAssistantDirectly,
    weather,
    locating,
    isGpsLocked,
    locateMe,
    searchLocation
  } = useApp();

  const [showSearch, setShowSearch] = useState(false);
  const [query, setQuery] = useState('');
  const [isStatusDetailsOpen, setIsStatusDetailsOpen] = useState(false);

  const isSafe = currentScenario.riskLevel === 'safe';
  const isAdvisory = currentScenario.riskLevel === 'advisory';
  const isDanger = currentScenario.riskLevel === 'danger';
  const bm = language === 'bm';

  const nearestShelter =
    currentScenario.shelters.find(s => s.id === currentScenario.nearestShelterId) ||
    currentScenario.shelters[0];

  const handlePrimaryAction = () => {
    setSelectedShelter(nearestShelter);
    setActiveTab('map');
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    const ok = await searchLocation(query);
    if (ok) {
      setQuery('');
      setShowSearch(false);
    }
  };

  return (
    <div className="screen-scroll-container">
      {/* ─── 1. Sleek Borderless Location & Live GPS Strip ───────────────────── */}
      <div className="location-strip">
        <div className="location-strip__info">
          <MapPin size={16} className="location-strip__pin" />
          <div key={`${currentScenario.locationName}-${language}`} className="cross-fade-text" style={{ minWidth: 0 }}>
            <div className="location-strip__name">
              <span>{currentScenario.locationName}</span>
              <span className={`gps-status-badge ${isGpsLocked ? 'gps-status-badge--live' : ''}`}>
                <span className="gps-status-dot" />
                <span>{isGpsLocked ? (bm ? 'GPS Aktif' : 'Live GPS') : (bm ? 'Lalai' : 'Default')}</span>
              </span>
            </div>
            <div className="location-strip__area tabular-mono">
              {currentScenario.locationArea} · {currentScenario.lat.toFixed(4)}°N, {currentScenario.lon.toFixed(4)}°E
            </div>
          </div>
        </div>

        <div className="location-strip__actions" style={{ width: showSearch ? '100%' : 'auto' }}>
          {showSearch ? (
            <form onSubmit={handleSearchSubmit} className="location-search-form">
              <input
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder={bm ? 'Cari bandar (cth: Ipoh, Taiping)...' : 'Enter city/town (e.g. Ipoh, Taiping)...'}
                className="location-search-input"
                autoFocus
              />
              <button
                type="submit"
                className="location-strip__btn location-strip__btn--primary"
                disabled={locating}
              >
                {bm ? 'Semak' : 'Check'}
              </button>
              <button
                type="button"
                className="location-strip__btn"
                onClick={() => setShowSearch(false)}
                aria-label={bm ? 'Tutup carian' : 'Close search'}
              >
                <X size={14} />
              </button>
            </form>
          ) : (
            <>
              <button
                type="button"
                className="location-strip__btn location-strip__btn--primary"
                onClick={locateMe}
                disabled={locating}
                title={bm ? 'Imbas lokasi GPS sebenar anda' : 'Scan your real-time GPS location'}
              >
                <LocateFixed size={13} className={locating ? 'spin-icon' : ''} />
                <span>
                  {locating
                    ? (bm ? 'Mengimbas…' : 'Scanning…')
                    : (bm ? 'Imbas Lokasi' : 'Scan My Location')}
                </span>
              </button>

              <button
                type="button"
                className="location-strip__btn"
                onClick={() => setShowSearch(true)}
                title={bm ? 'Semak kawasan lain' : 'Check another area'}
              >
                <Search size={13} />
                <span>{bm ? 'Cari Kawasan' : 'Check Area'}</span>
              </button>

              <button
                type="button"
                className="location-strip__btn location-strip__btn--icon"
                onClick={refreshFeeds}
                disabled={isRefreshing}
                title={t.pullToRefresh}
                aria-label={t.pullToRefresh}
              >
                <RotateCw size={13} className={isRefreshing ? 'spin-icon' : ''} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* ─── Responsive Dashboard Grid ───────────────────────────────────────── */}
      <div className="dashboard-grid">
        {/* Left Column: Dynamic Severity Hero Banner + Nearest Shelter + Radar */}
        <div className="dashboard-column">
          {/* 1. Dynamic Severity Hero Banner (Max 1 status badge) */}
          <div className={`status-card status-card--${currentScenario.riskLevel}`}>
            <div key={`${currentScenario.id}-${currentScenario.locationName}-${language}`} className="cross-fade-text">
              <div className="status-card__header">
                <div className="status-card__icon-badge">
                  {isSafe && <ShieldCheck size={24} />}
                  {isAdvisory && <AlertTriangle size={24} />}
                  {isDanger && <AlertOctagon size={24} />}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '6px' }}>
                    <span className="status-card__badge-pill">
                      {isDanger && <span className="hero-live-ping" />}
                      <span>
                        {isSafe
                          ? (bm ? 'SELAMAT • TIADA AMARAN' : 'SAFE • ALL CLEAR')
                          : isAdvisory
                            ? (bm ? 'NASIHAT • AWAS' : 'ADVISORY • CAUTION')
                            : (bm ? 'AMARAN • BANJIR KILAT' : 'WARNING • FLASH FLOOD')}
                      </span>
                    </span>
                    <span className="tabular-mono status-card__meta-text">
                      {weather
                        ? `IPU ${weather.ipuIndex} · ${Math.round(weather.tempC)}°C`
                        : 'NADMA / MET'}
                    </span>
                  </div>
                  <h1 className="status-card__headline">
                    {bm ? currentScenario.headlineBm : currentScenario.headlineEn}
                  </h1>
                </div>
              </div>

              <p className="status-card__directive">
                {bm ? currentScenario.directiveBm : currentScenario.directiveEn}
              </p>

              {/* Collapsible Drop Bar for Full Advisory & Data */}
              <button
                type="button"
                className="status-card__drop-bar"
                onClick={() => setIsStatusDetailsOpen(prev => !prev)}
                aria-expanded={isStatusDetailsOpen}
              >
                <span>
                  {isStatusDetailsOpen
                    ? t.hideFullAdvisory
                    : t.viewFullAdvisory}
                </span>
                <ChevronDown size={16} className={`drop-bar__chevron ${isStatusDetailsOpen ? 'drop-bar__chevron--rotated' : ''}`} />
              </button>

              {isStatusDetailsOpen && (
                <div className="drop-bar__expanded-content">
                  <div className="status-card__summary">
                    <strong>{bm ? 'Ringkasan Data Semasa: ' : 'Advisory & Telemetry Summary: '}</strong>
                    {bm ? currentScenario.hazardSummaryBm : currentScenario.hazardSummaryEn}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 2. Nearest Safe Shelter Card (Single Vertically-Centered Right Chevron) */}
          <div
            className="primary-action-card"
            onClick={handlePrimaryAction}
            role="button"
            tabIndex={0}
            onKeyDown={e => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                handlePrimaryAction();
              }
            }}
          >
            <div key={`${currentScenario.id}-${currentScenario.locationName}-${language}`} className="primary-action-card__content cross-fade-text">
              <div className="primary-action-card__icon">
                {isSafe ? <ShieldCheck size={22} /> : <ArrowRight size={22} />}
              </div>
              <div className="primary-action-card__body">
                <div className="primary-action-card__title">
                  {bm ? currentScenario.primaryActionBm : currentScenario.primaryActionEn}
                </div>
                <div className="primary-action-card__subtitle tabular-mono">
                  {bm
                    ? `${nearestShelter.nameBm} (${nearestShelter.distanceKm} km • ${nearestShelter.walkMinutes} ${t.walkMin})`
                    : `${nearestShelter.name} (${nearestShelter.distanceKm} km away • ${nearestShelter.walkMinutes} ${t.walkMin})`}
                </div>
              </div>
            </div>
            <ChevronRight size={20} className="primary-action-card__arrow" />
          </div>

          {/* 3. Live Situation & Shelter Radar Card (Curved Safe Route Around Hazard) */}
          <div
            className="section-card radar-preview-card"
            onClick={() => setActiveTab('map')}
            role="button"
            tabIndex={0}
            onKeyDown={e => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                setActiveTab('map');
              }
            }}
          >
            <div className="radar-preview-card__header">
              <div className="section-title" style={{ marginBottom: 0 }}>
                <Compass size={16} color="var(--brand-primary)" />
                <span>{bm ? 'Radar Situasi & PPS Terdekat' : 'Live Situation & Shelter Radar'}</span>
              </div>
              <span className="radar-open-link">
                <span>{bm ? 'Buka Peta' : 'Open Map'}</span>
                <ChevronRight size={14} />
              </span>
            </div>

            <div className="radar-viewport">
              <svg width="100%" height="100%" viewBox="0 0 100 40" preserveAspectRatio="none">
                {/* Soft Slate Roads */}
                <line x1="0" y1="22" x2="100" y2="22" stroke="var(--map-road-secondary)" strokeWidth="1.6" />
                <line x1="28" y1="0" x2="28" y2="40" stroke="var(--map-road-secondary)" strokeWidth="1.3" />
                <line x1="76" y1="0" x2="76" y2="40" stroke="var(--map-road-secondary)" strokeWidth="1.3" />
                <path d="M 0,32 Q 50,36 100,29" fill="none" stroke="var(--map-road-major)" strokeWidth="1.2" opacity="0.6" />

                {/* Subtle Blue River */}
                <path d="M 0,7 Q 45,12 100,5" fill="none" stroke="var(--map-water)" strokeWidth="3.5" strokeLinecap="round" />

                {/* Crisp Red Translucent Hazard Polygon (Centered at x:47-63, y:13-24) */}
                {currentScenario.hazards.length > 0 && (
                  <g>
                    <polygon
                      points="46,14 58,12 64,17 61,24 51,25 45,19"
                      fill="var(--danger-bg)"
                      fillOpacity="0.85"
                      stroke="var(--danger-accent)"
                      strokeWidth="0.9"
                    />
                    <circle cx="54" cy="18.5" r="1.3" fill="var(--danger-accent)" />
                  </g>
                )}

                {/* Safe Evacuation Route — Smoothly curves AROUND the south corridor (y:33-34), completely avoiding the hazard polygon */}
                <path
                  d={
                    currentScenario.hazards.length > 0
                      ? 'M 28 24 C 34 35, 66 36, 76 15'
                      : 'M 28 24 Q 52 22, 76 15'
                  }
                  fill="none"
                  stroke="var(--safe-accent)"
                  strokeWidth="1.5"
                  strokeDasharray="2.5 1.5"
                  strokeLinecap="round"
                />

                {/* User GPS Beacon */}
                <circle cx="28" cy="24" r="3.2" fill="var(--map-user-pin)" stroke="var(--bg-surface)" strokeWidth="1.2" />

                {/* Nearest Safe Shelter Marker (H / PPS) */}
                <circle cx="76" cy="15" r="4" fill="var(--map-shelter-pin)" stroke="var(--bg-surface)" strokeWidth="1.2" />
                <text x="76" y="16.3" textAnchor="middle" fill="var(--on-vivid)" fontSize="3.2" fontWeight="800">H</text>
              </svg>

              <div className="radar-hud-pill radar-hud-pill--left tabular-mono">
                <Navigation size={11} color="var(--safe-accent)" />
                <span>
                  {bm
                    ? `${nearestShelter.distanceKm} km · ${nearestShelter.walkMinutes} ${t.walkMin}`
                    : `${nearestShelter.distanceKm} km · ${nearestShelter.walkMinutes} ${t.walkMin}`}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Live Weather & IPU Telemetry + Hazards + Quick Guidance + SOS */}
        <div className="dashboard-column">
          {/* Live Weather & Malaysian IPU Haze Monitor */}
          <LiveWeatherCard />

          {/* 4. Active Hazards OR All-Clear Confirmation (Max 1 status badge) */}
          {currentScenario.hazards.length > 0 ? (
            <div className="section-card">
              <div className="section-title">
                <Flame size={16} color="var(--danger-accent)" />
                <span>{t.hazardsNearbyTitle} ({currentScenario.hazards.length})</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {currentScenario.hazards.map(h => (
                  <div
                    key={h.id}
                    className={`hazard-item-tile hazard-item-tile--${h.severity}`}
                  >
                    <div style={{ fontWeight: 700, fontSize: '13.5px', color: 'var(--text-primary)' }}>
                      {bm ? h.titleBm : h.title}
                    </div>
                    <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginTop: '3px', lineHeight: 1.45 }}>
                      {bm ? h.descriptionBm : h.descriptionEn}
                    </div>
                    {h.waterDepthMeters && (
                      <div className="tabular-mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11.5px', fontWeight: 700, color: 'var(--danger-accent)', marginTop: '6px' }}>
                        <Waves size={12} />
                        <span>{t.waterDepth}: ~{h.waterDepthMeters}m</span>
                      </div>
                    )}
                    {h.ipuValue && (
                      <div className="tabular-mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11.5px', fontWeight: 700, color: 'var(--advisory-accent)', marginTop: '6px' }}>
                        <Wind size={12} />
                        <span>{bm ? 'Bacaan IPU Semasa' : 'Live IPU Reading'}: {h.ipuValue}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="section-card all-clear-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '13.5px', color: 'var(--safe-text)' }}>
                <CheckCircle2 size={18} color="var(--safe-accent)" />
                <span>
                  {bm
                    ? 'Tiada Bahaya Banjir, Ribut atau Jerebu Dikesan'
                    : 'No Active Flood, Storm, or Haze Hazards Detected'}
                </span>
              </div>
              <div style={{ fontSize: '12.5px', marginTop: '4px', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                {bm
                  ? `Semua penunjuk cuaca, paras sungai, dan IPU (${weather ? `IPU ${weather.ipuIndex}` : 'Normal'}) berada pada paras selamat di sekitar ${currentScenario.locationName}.`
                  : `All rainfall, river basin, and Malaysian IPU indicators (${weather ? `IPU ${weather.ipuIndex}` : 'Normal'}) are within safe thresholds around ${currentScenario.locationName}.`}
              </div>
            </div>
          )}

          {/* 5. 1-Tap AI Safety Guidance Chips (Crisp SVG Icons) */}
          <div className="section-card">
            <div className="section-title">
              <MessageSquareQuote size={16} color="var(--brand-primary)" />
              <span>{t.quickQuestionsTitle}</span>
            </div>
            <div className="chips-container">
              <button
                type="button"
                className="chip-button"
                onClick={() => askAssistantDirectly('pack')}
              >
                <span className="chip-button__left">
                  <span className="chip-icon-box">
                    <Backpack size={15} />
                  </span>
                  <span>{t.chipPack}</span>
                </span>
                <ChevronRight size={16} color="var(--text-muted)" />
              </button>
              <button
                type="button"
                className="chip-button"
                onClick={() => askAssistantDirectly('drive')}
              >
                <span className="chip-button__left">
                  <span className="chip-icon-box">
                    <Car size={15} />
                  </span>
                  <span>{t.chipDrive}</span>
                </span>
                <ChevronRight size={16} color="var(--text-muted)" />
              </button>
              <button
                type="button"
                className="chip-button"
                onClick={() => askAssistantDirectly('power')}
              >
                <span className="chip-button__left">
                  <span className="chip-icon-box">
                    <Zap size={15} />
                  </span>
                  <span>{t.chipPower}</span>
                </span>
                <ChevronRight size={16} color="var(--text-muted)" />
              </button>
              <button
                type="button"
                className="chip-button"
                onClick={() => askAssistantDirectly('trapped')}
              >
                <span className="chip-button__left">
                  <span className="chip-icon-box">
                    <Home size={15} />
                  </span>
                  <span>{t.chipTrapped}</span>
                </span>
                <ChevronRight size={16} color="var(--text-muted)" />
              </button>
            </div>
          </div>

          {/* 6. Emergency SOS Direct Call Strip */}
          <div
            className="sos-banner-strip"
            onClick={() => setActiveTab('sos')}
            role="button"
            tabIndex={0}
            onKeyDown={e => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                setActiveTab('sos');
              }
            }}
          >
            <div className="sos-banner-strip__text">
              <div className="sos-banner-strip__title">
                <PhoneCall size={17} />
                <span>{t.sosDirectBanner}</span>
              </div>
              <div className="sos-banner-strip__subtitle">
                {t.sosSubtext}
              </div>
            </div>
            <button type="button" className="sos-banner-strip__btn tabular-mono">
              {t.callNow} (999)
            </button>
          </div>

          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textAlign: 'center', padding: '2px 0 10px' }}>
            {t.emergencyDisclaimer}
          </div>
        </div>
      </div>
    </div>
  );
};
