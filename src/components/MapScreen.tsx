import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Navigation,
  Phone,
  Coffee,
  Droplets,
  Activity,
  BatteryCharging,
  Home,
  Plus,
  Minus,
  Crosshair,
  ChevronUp,
  ChevronDown,
  LocateFixed,
  Radio,
  Mountain,
  AlertTriangle,
  Search,
  X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { ShelterInfo } from '../types';
import { GoogleMapView, type RouteInfo } from './GoogleMapView';
import { DraggableBottomSheet, type SheetSnapPoint } from './DraggableBottomSheet';
import { hasGoogleKey, resolveGoogleMapsKey } from '../services/googleMaps';
import { getShelterMetrics } from '../data/geo';

export const MapScreen: React.FC = () => {
  const {
    language,
    currentScenario,
    selectedShelter,
    setSelectedShelter,
    userLocation,
    isGpsLocked,
    locateMe,
    locating,
    searchLocation,
    weather,
    themeId,
    shelterRoutes,
    setShelterRoute,
    mapLayerOverride,
    setMapLayerOverride,
    t
  } = useApp();

  const [showMapSearch, setShowMapSearch] = useState(false);
  const [mapSearchQuery, setMapSearchQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'hazards' | 'shelters'>('all');
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [sheetSnap, setSheetSnap] = useState<SheetSnapPoint>('half');
  const [liveSheetHeight, setLiveSheetHeight] = useState<number>(226);

  const viewportRef = useRef<HTMLDivElement>(null);
  const [viewportHeight, setViewportHeight] = useState<number>(560);

  const [keyReady, setKeyReady] = useState<boolean>(() => hasGoogleKey());
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [elevation, setElevation] = useState<{ shelter: number | null; user: number | null }>({ shelter: 41, user: 43 });
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [zoomInSignal, setZoomInSignal] = useState(0);
  const [zoomOutSignal, setZoomOutSignal] = useState(0);

  const isDarkTheme = themeId === 'monsoon';
  const bm = language === 'bm';
  const userCoord = { x: 50, y: 50 };

  // Observe available map viewport height for dynamic DraggableBottomSheet snap points
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) setViewportHeight(h);
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  useEffect(() => {
    if (keyReady) return;
    let active = true;
    resolveGoogleMapsKey().then(k => {
      if (active && k) {
        setKeyReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, [keyReady]);

  const useGoogle = keyReady && !googleError;
  const activeSvgLayer: 'roadmap' | 'dark' | 'terrain' | 'hybrid' =
    mapLayerOverride === 'auto' ? (isDarkTheme ? 'dark' : 'roadmap') : mapLayerOverride;

  const handleShelterClick = useCallback(
    (shelter: ShelterInfo) => {
      setSelectedShelter(shelter);
      setSheetSnap(prev => (prev === 'peek' ? 'half' : prev));
    },
    [setSelectedShelter]
  );

  const handleMapCanvasTap = useCallback(() => {
    setSheetSnap(prev => (prev === 'expanded' ? 'half' : prev));
  }, []);

  const handleZoomIn = () => {
    if (useGoogle) {
      setZoomInSignal(n => n + 1);
    } else {
      setZoomLevel(prev => Math.min(prev + 0.35, 2.4));
    }
  };

  const handleZoomOut = () => {
    if (useGoogle) {
      setZoomOutSignal(n => n + 1);
    } else {
      setZoomLevel(prev => Math.max(prev - 0.35, 0.9));
    }
  };

  const handleRecenter = () => {
    setZoomLevel(1);
    setRecenterSignal(n => n + 1);
  };

  const handleLocateAndCenter = () => {
    locateMe();
    setRecenterSignal(n => n + 1);
  };

  const handleStartNavigation = () => {
    if (!selectedShelter) return;
    if (typeof selectedShelter.lat === 'number' && typeof selectedShelter.lon === 'number') {
      const originLat = isGpsLocked && userLocation ? userLocation.lat : currentScenario.lat;
      const originLon = isGpsLocked && userLocation ? userLocation.lon : currentScenario.lon;
      const origin = `${originLat},${originLon}`;
      const dest = `${selectedShelter.lat},${selectedShelter.lon}`;
      window.open(
        `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${dest}&travelmode=walking`,
        '_blank'
      );
      return;
    }
    const query = encodeURIComponent(`${selectedShelter.name}, ${selectedShelter.address}`);
    window.open(`https://www.google.com/maps/search/?api=1&query=${query}`, '_blank');
  };

  const handleToggleChevron = () => {
    if (sheetSnap === 'peek') setSheetSnap('half');
    else if (sheetSnap === 'half') setSheetSnap('expanded');
    else setSheetSnap('half');
  };

  const cachedRoute = selectedShelter ? shelterRoutes[selectedShelter.id] : null;
  const metrics = selectedShelter ? getShelterMetrics(selectedShelter, cachedRoute) : null;

  const shelterElev = elevation.shelter ?? 41;
  const userElev = elevation.user ?? 43;
  const elevDiff = Math.abs(Math.round(shelterElev - userElev));
  const isLower = shelterElev < userElev;

  // Keep right-edge floating controls cleanly positioned above the bottom sheet
  const maxControlsBottom = Math.max(120, viewportHeight - 196);
  const controlsBottomPx = Math.min(maxControlsBottom, Math.round(liveSheetHeight + 14));

  return (
    <div className="map-screen-layout">
      {/* 1. Clean Single-Row Non-Truncating Map Header Toolbar (All, Shelters, Search, GPS) */}
      <div className="map-header-toolbar">
        {showMapSearch ? (
          <form
            onSubmit={async e => {
              e.preventDefault();
              if (!mapSearchQuery.trim()) return;
              const ok = await searchLocation(mapSearchQuery);
              if (ok) {
                setMapSearchQuery('');
                setShowMapSearch(false);
                setRecenterSignal(n => n + 1);
              }
            }}
            className="map-search-bar-form"
          >
            <input
              type="text"
              value={mapSearchQuery}
              onChange={e => setMapSearchQuery(e.target.value)}
              placeholder={bm ? 'Cari bandar (cth. Ipoh, Perak)…' : 'Search town (e.g. Ipoh, Perak)…'}
              autoFocus
              className="location-search-input"
            />
            <button type="submit" className="map-filter-pill active">
              {bm ? 'Cari' : 'Go'}
            </button>
            <button
              type="button"
              className="map-filter-pill"
              onClick={() => setShowMapSearch(false)}
              aria-label={bm ? 'Tutup carian' : 'Close search'}
              style={{ padding: '6px 9px' }}
            >
              <X size={14} />
            </button>
          </form>
        ) : (
          <div className="map-toolbar-scroll-row" role="toolbar" aria-label="Map Filters & Location">
            <button
              type="button"
              className={`map-filter-pill ${filter === 'all' ? 'active' : ''}`}
              onClick={() => setFilter('all')}
            >
              {t.mapFilterAll} ({currentScenario.shelters.length})
            </button>

            <button
              type="button"
              className={`map-filter-pill ${filter === 'shelters' ? 'active' : ''}`}
              onClick={() => setFilter('shelters')}
            >
              {t.mapFilterShelters} ({currentScenario.shelters.length})
            </button>

            <div className="map-toolbar-spacer" />

            <button
              type="button"
              className="map-filter-pill map-filter-pill--icon-label"
              onClick={() => setShowMapSearch(true)}
              title={bm ? 'Cari bandar atau negeri' : 'Search city or state'}
            >
              <Search size={13} />
              <span>{bm ? 'Cari' : 'Search'}</span>
            </button>

            <button
              type="button"
              className="map-filter-pill active map-filter-pill--icon-label"
              onClick={handleLocateAndCenter}
              disabled={locating}
              title={bm ? 'Kesan lokasi GPS saya' : 'Detect my live GPS location'}
            >
              <LocateFixed size={13} className={locating ? 'spin-icon' : ''} />
              <span>{locating ? 'GPS…' : 'GPS'}</span>
            </button>
          </div>
        )}
      </div>

      {/* 2. Hero Interactive Map Viewport */}
      <div ref={viewportRef} className="map-viewport-frame">
        {/* Layer Pills for offline vector fallback */}
        {!useGoogle && (
          <div className="map-layer-pills-bar">
            {([
              { id: 'roadmap', en: 'Map', bm: 'Peta' },
              { id: 'dark', en: 'Dark', bm: 'Gelap' },
              { id: 'terrain', en: 'Terrain', bm: 'Rupa Bumi' },
              { id: 'hybrid', en: 'Satellite', bm: 'Satelit' }
            ] as const).map(layer => (
              <button
                key={layer.id}
                type="button"
                className={`map-floating-layer-pill ${activeSvgLayer === layer.id ? 'active' : ''}`}
                onClick={() => setMapLayerOverride(layer.id)}
              >
                {bm ? layer.bm : layer.en}
              </button>
            ))}
          </div>
        )}

        {useGoogle && (
          <GoogleMapView
            scenario={currentScenario}
            userGrid={userCoord}
            userLocation={userLocation}
            isGpsLocked={isGpsLocked}
            isDarkTheme={isDarkTheme}
            mapLayerOverride={mapLayerOverride}
            onMapLayerChange={setMapLayerOverride}
            selectedShelter={selectedShelter}
            cachedRoute={cachedRoute}
            filter={filter}
            language={language}
            recenterSignal={recenterSignal}
            zoomInSignal={zoomInSignal}
            zoomOutSignal={zoomOutSignal}
            youAreHere={t.youAreHere}
            onSelectShelter={handleShelterClick}
            onMapTap={handleMapCanvasTap}
            onRoute={setRoute}
            onRouteResolved={setShelterRoute}
            onElevation={(shelter, user) => {
              if (shelter !== null && user !== null) {
                setElevation({ shelter, user });
              }
            }}
            onFail={setGoogleError}
          />
        )}

        {/* Vector Fallback Canvas (if offline or Maps JS blocked) */}
        {!useGoogle && (
          <svg
            className="map-svg-canvas"
            viewBox="0 0 100 85"
            preserveAspectRatio="xMidYMid slice"
            style={{ transform: `scale(${zoomLevel})` }}
            onClick={handleMapCanvasTap}
          >
            <defs>
              <linearGradient id="riverGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="var(--map-water)" stopOpacity="0.85" />
                <stop offset="100%" stopColor="var(--map-water-dark)" stopOpacity="0.95" />
              </linearGradient>
            </defs>

            <rect
              width="100"
              height="85"
              fill={
                activeSvgLayer === 'hybrid' || activeSvgLayer === 'dark'
                  ? 'var(--avatar-slate-800)'
                  : 'var(--map-land)'
              }
            />

            <line x1="0" y1="15" x2="100" y2="15" stroke="var(--map-road-secondary)" strokeWidth="1.2" />
            <line x1="0" y1="36" x2="100" y2="36" stroke="var(--map-road-secondary)" strokeWidth="1.2" />
            <line x1="0" y1="70" x2="100" y2="70" stroke="var(--map-road-secondary)" strokeWidth="1.2" />
            <line x1="18" y1="0" x2="18" y2="85" stroke="var(--map-road-secondary)" strokeWidth="1.2" />
            <line x1="75" y1="0" x2="75" y2="85" stroke="var(--map-road-secondary)" strokeWidth="1.2" />

            <line x1="0" y1="50" x2="100" y2="50" stroke="var(--map-road-major)" strokeWidth="2.8" />
            <line x1="0" y1="50" x2="100" y2="50" stroke="var(--map-road-stripe)" strokeWidth="1" strokeDasharray="2 2" />

            <path d="M 0,28 Q 50,32 100,24" fill="none" stroke="var(--map-road-artery)" strokeWidth="3" />
            <path d="M 0,28 Q 50,32 100,24" fill="none" stroke="var(--map-road-artery-stripe)" strokeWidth="1" />

            <line x1="48" y1="0" x2="48" y2="85" stroke="var(--map-road-major)" strokeWidth="2.5" />
            <line x1="48" y1="0" x2="48" y2="85" stroke="var(--map-road-stripe)" strokeWidth="1" strokeDasharray="2 2" />

            <path
              d="M -5,8 Q 30,18 55,10 T 105,18"
              fill="none"
              stroke="url(#riverGradient)"
              strokeWidth="5"
              strokeLinecap="round"
            />

            {selectedShelter && metrics && (
              <g>
                <path
                  d={`M ${userCoord.x} ${userCoord.y} Q 62 42, ${selectedShelter.coords.x} ${selectedShelter.coords.y}`}
                  fill="none"
                  stroke="var(--safe-accent)"
                  strokeWidth="2.2"
                  strokeDasharray="3 2"
                  strokeLinecap="round"
                />
                <rect x="34" y="39" width="27" height="4.6" rx="2.3" fill="var(--safe-accent)" />
                <text
                  x="47.5"
                  y="42.1"
                  textAnchor="middle"
                  fill="var(--on-vivid)"
                  fontSize="2.1"
                  fontWeight="800"
                >
                  {metrics.distanceKm} km • {metrics.walkMinutes} {t.walkMin}
                </text>
              </g>
            )}

            {(filter === 'all' || filter === 'shelters') &&
              currentScenario.shelters.map(s => {
                const isSelected = selectedShelter?.id === s.id;
                return (
                  <g
                    key={s.id}
                    onClick={e => {
                      e.stopPropagation();
                      handleShelterClick(s);
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <circle
                      cx={s.coords.x}
                      cy={s.coords.y}
                      r="4.2"
                      fill={isSelected ? 'var(--brand-primary)' : 'var(--map-shelter-pin)'}
                      stroke="var(--bg-surface)"
                      strokeWidth="1.2"
                    />
                    <text
                      x={s.coords.x}
                      y={s.coords.y + 1.2}
                      textAnchor="middle"
                      fill="var(--on-vivid)"
                      fontSize="3.4"
                      fontWeight="bold"
                    >
                      H
                    </text>

                    <rect
                      x={s.coords.x - 18}
                      y={s.coords.y + 6}
                      width="36"
                      height="5"
                      rx="2.5"
                      fill={isSelected ? 'var(--brand-primary)' : 'var(--bg-surface)'}
                      stroke={isSelected ? 'var(--brand-primary)' : 'var(--border-strong)'}
                      strokeWidth="0.6"
                    />
                    <text
                      x={s.coords.x}
                      y={s.coords.y + 9.3}
                      textAnchor="middle"
                      fill={isSelected ? 'var(--on-vivid)' : 'var(--text-primary)'}
                      fontSize="2.0"
                      fontWeight="700"
                    >
                      {s.name.length > 15 ? `${s.name.substring(0, 14)}…` : s.name} ({s.capacityCurrent}/{s.capacityTotal})
                    </text>
                  </g>
                );
              })}

            <g>
              <circle
                cx={userCoord.x}
                cy={userCoord.y}
                r="3.8"
                fill="var(--map-user-pin)"
                stroke="var(--bg-surface)"
                strokeWidth="1.4"
              />
              <circle cx={userCoord.x} cy={userCoord.y} r="1.6" fill="var(--on-vivid)" />
              <rect x={userCoord.x - 12} y={userCoord.y - 8.5} width="24" height="4.2" rx="2.1" fill="var(--text-primary)" />
              <text
                x={userCoord.x}
                y={userCoord.y - 5.6}
                textAnchor="middle"
                fill="var(--text-inverse)"
                fontSize="2.1"
                fontWeight="800"
              >
                {t.youAreHere}
              </text>
            </g>
          </svg>
        )}

        {/* Live Telemetry Floating Pill (Cleanly below layer pills so zero overlap on 390px mobile) */}
        <div
          className="map-telemetry-floating-pill tabular-mono"
          style={{ top: 52, right: 12 }}
        >
          <Radio size={11} color="var(--brand-primary)" />
          <span>{currentScenario.locationName}</span>
          {weather && (
            <span style={{ color: 'var(--brand-primary)', fontWeight: 800 }}>
              · IPU {weather.ipuIndex}
            </span>
          )}
        </div>

        {/* Sleek Floating Right-Edge Map Controls (+ / - / Recenter) cleanly positioned above the bottom sheet */}
        <div
          className="map-floating-controls"
          style={{ bottom: `${controlsBottomPx}px` }}
          role="group"
          aria-label="Map Zoom & Recenter Controls"
        >
          <button
            type="button"
            className="map-floating-ctrl-btn"
            onClick={handleZoomIn}
            title={bm ? 'Zum Masuk' : 'Zoom In'}
            aria-label={bm ? 'Zum Masuk' : 'Zoom In'}
          >
            <Plus size={18} />
          </button>
          <button
            type="button"
            className="map-floating-ctrl-btn"
            onClick={handleZoomOut}
            title={bm ? 'Zum Keluar' : 'Zoom Out'}
            aria-label={bm ? 'Zum Keluar' : 'Zoom Out'}
          >
            <Minus size={18} />
          </button>
          <button
            type="button"
            className="map-floating-ctrl-btn map-floating-ctrl-btn--locate"
            onClick={handleRecenter}
            title={bm ? 'Pusatkan semula ke lokasi anda' : 'Recenter on your location'}
            aria-label={bm ? 'Pusatkan semula ke lokasi anda' : 'Recenter on your location'}
          >
            <Crosshair size={18} />
          </button>
        </div>

        {/* 3. Native-Grade Touch-Draggable Bottom Sheet (peek / half / expanded) */}
        {selectedShelter && metrics && (
          <DraggableBottomSheet
            snap={sheetSnap}
            onSnapChange={setSheetSnap}
            containerHeight={viewportHeight}
            onHeightChange={setLiveSheetHeight}
            ariaLabel={bm ? 'Maklumat Pusat Pemindahan' : 'Evacuation Shelter Details'}
            header={
              <div className="draggable-sheet__header-inner">
                <div className="shelter-sheet-top-row">
                  <div className="shelter-sheet-badge-meta">
                    <span className={`shelter-status-pill shelter-status-pill--${selectedShelter.status}`}>
                      {selectedShelter.status === 'open' ? t.openStatus : t.limitedStatus}
                    </span>
                    <span className="tabular-mono shelter-sheet-eta">
                      {metrics.distanceKm} km • {metrics.walkMinutes} {t.walkMin}
                    </span>
                  </div>

                  <button
                    type="button"
                    className="shelter-sheet-toggle-btn"
                    onClick={handleToggleChevron}
                    title={sheetSnap === 'expanded' ? 'Collapse Shelter Details' : 'Expand Shelter Details'}
                    aria-label={sheetSnap === 'expanded' ? 'Collapse Shelter Details' : 'Expand Shelter Details'}
                  >
                    {sheetSnap === 'expanded' ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                  </button>
                </div>

                <div className={`shelter-sheet-title ${sheetSnap === 'peek' ? 'shelter-sheet-title--truncate' : ''}`}>
                  {bm ? selectedShelter.nameBm : selectedShelter.name}
                </div>
              </div>
            }
            details={
              <div className="draggable-sheet__details-inner">
                <div className="shelter-sheet-sub">
                  <div>{selectedShelter.address}</div>

                  {/* Elevation & Realistic Driving Time Info Row */}
                  <div className="shelter-meta-pills-row">
                    <div className="shelter-elevation-row tabular-mono">
                      <Mountain size={13} color="var(--brand-primary)" />
                      <span>
                        {Math.round(shelterElev)}m • {elevDiff}m{' '}
                        {isLower
                          ? bm
                            ? 'lebih rendah daripada anda'
                            : 'lower than you'
                          : bm
                            ? 'lebih tinggi daripada anda'
                            : 'higher than you'}
                      </span>
                    </div>
                  </div>

                  {(useGoogle || route) && (
                    <div className="shelter-road-advisory">
                      <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                      <span>
                        {bm
                          ? `Semak keadaan jalan banjir sebelum bergerak (~${metrics.driveMinutes} min memandu jika jalan selamat).`
                          : `Check road conditions for standing water before moving (~${metrics.driveMinutes} min drive if clear).`}
                      </span>
                    </div>
                  )}
                </div>

                {/* Visual Progress Bar for Shelter Capacity */}
                <div className="shelter-capacity-block">
                  <div className="shelter-capacity-header">
                    <span>{t.capacity}</span>
                    <span className="tabular-mono">
                      {selectedShelter.capacityCurrent} / {selectedShelter.capacityTotal} {t.spotsLeft}
                    </span>
                  </div>
                  <div className="capacity-bar-container">
                    <div
                      className="capacity-bar-fill"
                      style={{
                        width: `${Math.max(4, (selectedShelter.capacityCurrent / selectedShelter.capacityTotal) * 100)}%`,
                        background:
                          selectedShelter.capacityCurrent / selectedShelter.capacityTotal > 0.8
                            ? 'var(--advisory-badge)'
                            : 'var(--safe-accent)'
                      }}
                    />
                  </div>
                </div>

                {/* Amenity Chips */}
                <div className="shelter-amenities-row">
                  {selectedShelter.amenities.includes('food') && (
                    <span className="amenity-badge">
                      <Coffee size={12} /> {bm ? 'Makanan' : 'Food Pack'}
                    </span>
                  )}
                  {selectedShelter.amenities.includes('water') && (
                    <span className="amenity-badge">
                      <Droplets size={12} /> {bm ? 'Air Bersih' : 'Clean Water'}
                    </span>
                  )}
                  {selectedShelter.amenities.includes('medical') && (
                    <span className="amenity-badge">
                      <Activity size={12} /> {bm ? 'Bantuan Cemas' : 'First-Aid'}
                    </span>
                  )}
                  {selectedShelter.amenities.includes('power') && (
                    <span className="amenity-badge">
                      <BatteryCharging size={12} /> {bm ? 'Pengecas' : 'Phone Charging'}
                    </span>
                  )}
                  {selectedShelter.amenities.includes('bedding') && (
                    <span className="amenity-badge">
                      <Home size={12} /> {bm ? 'Tempat Tidur' : 'Bedding'}
                    </span>
                  )}
                </div>
              </div>
            }
            actions={
              <div className="shelter-action-grid">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={handleStartNavigation}
                >
                  <Navigation size={15} />
                  <span>{t.navigateBtn}</span>
                </button>
                <a
                  href={`tel:${selectedShelter.phone}`}
                  className="btn btn--secondary"
                  style={{ textDecoration: 'none' }}
                >
                  <Phone size={15} />
                  <span>{t.callShelterBtn}</span>
                </a>
              </div>
            }
          />
        )}
      </div>
    </div>
  );
};
