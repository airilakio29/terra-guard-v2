import React, { useState, useEffect } from 'react';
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
  Search
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { ShelterInfo } from '../types';
import { GoogleMapView, type RouteInfo } from './GoogleMapView';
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
    t
  } = useApp();
  const [showMapSearch, setShowMapSearch] = useState(false);
  const [mapSearchQuery, setMapSearchQuery] = useState('');

  const [filter, setFilter] = useState<'all' | 'hazards' | 'shelters'>('all');
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [isSheetMinimized, setIsSheetMinimized] = useState<boolean>(false);
  const [svgMapLayer, setSvgMapLayer] = useState<'map' | 'terrain' | 'satellite' | 'traffic'>('map');

  const [keyReady, setKeyReady] = useState<boolean>(() => hasGoogleKey());
  const [googleError, setGoogleError] = useState<string | null>(null);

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
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [elevation, setElevation] = useState<{ shelter: number | null; user: number | null }>({ shelter: 41, user: 43 });
  const [recenterSignal, setRecenterSignal] = useState(0);

  const userCoord = { x: 50, y: 50 };
  const bm = language === 'bm';

  const handleShelterClick = (shelter: ShelterInfo) => {
    setSelectedShelter(shelter);
    setIsSheetMinimized(false);
  };

  const handleZoomIn = () => {
    setZoomLevel(prev => Math.min(prev + 0.35, 2.4));
  };

  const handleZoomOut = () => {
    setZoomLevel(prev => Math.max(prev - 0.35, 0.9));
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

  const metrics = selectedShelter ? getShelterMetrics(selectedShelter) : null;
  const shelterElev = elevation.shelter ?? 41;
  const userElev = elevation.user ?? 43;
  const elevDiff = Math.abs(Math.round(shelterElev - userElev));
  const isLower = shelterElev < userElev;

  return (
    <div className="map-screen-layout">
      {/* 1. Map Header Toolbar */}
      <div className="map-header-toolbar">
        {/* Filter Pills */}
        <div className="map-filter-group">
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
        </div>

        {/* Map Control Actions */}
        <div className="map-action-controls" style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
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
              style={{ display: 'flex', alignItems: 'center', gap: '4px' }}
            >
              <input
                type="text"
                value={mapSearchQuery}
                onChange={e => setMapSearchQuery(e.target.value)}
                placeholder={bm ? 'Cari bandar (cth. Ipoh, Perak)...' : 'Search town (e.g. Ipoh, Perak)...'}
                autoFocus
                className="location-search-input"
                style={{ width: '140px', padding: '5px 10px' }}
              />
              <button
                type="submit"
                className="map-filter-pill active"
                style={{ padding: '5px 10px', fontSize: '11px' }}
              >
                {bm ? 'Cari' : 'Go'}
              </button>
              <button
                type="button"
                className="map-ctrl-btn"
                onClick={() => setShowMapSearch(false)}
              >
                ✕
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="map-filter-pill"
              onClick={() => setShowMapSearch(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 10px' }}
              title={bm ? 'Cari bandar atau negeri' : 'Search city or state'}
            >
              <Search size={13} />
              <span>{bm ? 'Cari' : 'Search'}</span>
            </button>
          )}

          <button
            type="button"
            className="map-filter-pill active"
            onClick={handleLocateAndCenter}
            disabled={locating}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 10px' }}
            title={bm ? 'Kesan lokasi GPS saya' : 'Detect my live GPS location'}
          >
            <LocateFixed size={13} className={locating ? 'spin-icon' : ''} />
            <span>{locating ? 'GPS…' : 'GPS'}</span>
          </button>
          <button
            type="button"
            className="map-ctrl-btn"
            onClick={handleRecenter}
            title="Recenter on your location"
          >
            <Crosshair size={16} />
          </button>
          {!useGoogle && (
            <>
              <button
                type="button"
                className="map-ctrl-btn"
                onClick={handleZoomIn}
                title="Zoom In"
              >
                <Plus size={16} />
              </button>
              <button
                type="button"
                className="map-ctrl-btn"
                onClick={handleZoomOut}
                title="Zoom Out"
              >
                <Minus size={16} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* 2. Hero Interactive Map Viewport */}
      <div className="map-viewport-frame">
        {/* Compact Floating White Layer Pills (shadow-md) for SVG mode */}
        {!useGoogle && (
          <div className="map-layer-pills-bar">
            {([
              { id: 'map', en: 'Map', bm: 'Peta' },
              { id: 'terrain', en: 'Terrain', bm: 'Rupa Bumi' },
              { id: 'satellite', en: 'Satellite', bm: 'Satelit' },
              { id: 'traffic', en: 'Traffic', bm: 'Trafik' }
            ] as const).map(layer => (
              <button
                key={layer.id}
                type="button"
                className={`map-floating-layer-pill ${svgMapLayer === layer.id ? 'active' : ''}`}
                onClick={() => setSvgMapLayer(layer.id)}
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
            selectedShelter={selectedShelter}
            filter={filter}
            language={language}
            recenterSignal={recenterSignal}
            youAreHere={t.youAreHere}
            onSelectShelter={handleShelterClick}
            onRoute={setRoute}
            onElevation={(shelter, user) => {
              if (shelter !== null && user !== null) {
                setElevation({ shelter, user });
              }
            }}
            onFail={setGoogleError}
          />
        )}

        {/* High Resolution SVG Vector Canvas Fallback */}
        {!useGoogle && (
          <svg
            className="map-svg-canvas"
            viewBox="0 0 100 85"
            preserveAspectRatio="xMidYMid slice"
            style={{ transform: `scale(${zoomLevel})` }}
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
              fill={svgMapLayer === 'satellite' ? 'var(--avatar-slate-800)' : 'var(--map-land)'}
            />

            <line x1="0" y1="15" x2="100" y2="15" stroke="var(--map-road-secondary)" strokeWidth="1.2" />
            <line x1="0" y1="36" x2="100" y2="36" stroke="var(--map-road-secondary)" strokeWidth="1.2" />
            <line x1="0" y1="70" x2="100" y2="70" stroke="var(--map-road-secondary)" strokeWidth="1.2" />
            <line x1="18" y1="0" x2="18" y2="85" stroke="var(--map-road-secondary)" strokeWidth="1.2" />
            <line x1="75" y1="0" x2="75" y2="85" stroke="var(--map-road-secondary)" strokeWidth="1.2" />

            <line x1="0" y1="50" x2="100" y2="50" stroke={svgMapLayer === 'traffic' ? 'var(--safe-accent)' : 'var(--map-road-major)'} strokeWidth="2.8" />
            <line x1="0" y1="50" x2="100" y2="50" stroke="var(--map-road-stripe)" strokeWidth="1" strokeDasharray="2 2" />

            <path d="M 0,28 Q 50,32 100,24" fill="none" stroke={svgMapLayer === 'traffic' ? 'var(--advisory-accent)' : 'var(--map-road-artery)'} strokeWidth="3" />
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
                <rect
                  x="35"
                  y="39"
                  width="25"
                  height="4.6"
                  rx="2.3"
                  fill="var(--safe-accent)"
                />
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

            {(filter === 'all' || filter === 'shelters') && currentScenario.shelters.map(s => {
              const isSelected = selectedShelter?.id === s.id;
              return (
                <g
                  key={s.id}
                  onClick={() => handleShelterClick(s)}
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
              <circle
                cx={userCoord.x}
                cy={userCoord.y}
                r="1.6"
                fill="var(--on-vivid)"
              />

              <rect
                x={userCoord.x - 12}
                y={userCoord.y - 8.5}
                width="24"
                height="4.2"
                rx="2.1"
                fill="var(--text-primary)"
              />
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

        {/* Live Telemetry Badge */}
        <div
          className="map-telemetry-floating-pill tabular-mono"
          style={{
            top: 12,
            right: 12
          }}
        >
          <Radio size={11} color="var(--brand-primary)" />
          <span>{currentScenario.locationName}</span>
          {weather && (
            <span style={{ color: 'var(--brand-primary)', fontWeight: 800 }}>
              · IPU {weather.ipuIndex}
            </span>
          )}
        </div>

        {/* 3. Floating Shelter Bottom Sheet with Drag Handle, Clean Elevation Badge, Visual Progress Bar & Crisp Amenity Chips */}
        {selectedShelter && metrics && (
          <>
            {!isSheetMinimized && (
              <div
                className="map-sheet-backdrop"
                onClick={() => setIsSheetMinimized(true)}
                aria-hidden="true"
              />
            )}
            <div className={`floating-shelter-sheet ${isSheetMinimized ? 'floating-shelter-sheet--minimized' : ''}`}>
              {/* Drag Handle Bar */}
              <div
                className="shelter-sheet-drag-handle-wrap"
                onClick={() => setIsSheetMinimized(!isSheetMinimized)}
                role="button"
                tabIndex={0}
                aria-label="Toggle shelter sheet"
                onKeyDown={e => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    setIsSheetMinimized(!isSheetMinimized);
                  }
                }}
              >
                <div className="shelter-sheet-drag-handle" />
              </div>

              <div className="shelter-sheet-top-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flexWrap: 'wrap' }}>
                  {/* Strictly 1 status pill on the card */}
                  <span
                    className={`shelter-status-pill shelter-status-pill--${selectedShelter.status}`}
                  >
                    {selectedShelter.status === 'open' ? t.openStatus : t.limitedStatus}
                  </span>
                  {/* Unified shared distance & walking ETA */}
                  <span className="tabular-mono" style={{ fontSize: '13px', fontWeight: 700, color: 'var(--brand-primary)' }}>
                    {metrics.distanceKm} km • {metrics.walkMinutes} {t.walkMin}
                  </span>
                </div>

                <button
                  type="button"
                  className="shelter-sheet-toggle-btn"
                  onClick={() => setIsSheetMinimized(!isSheetMinimized)}
                  title={isSheetMinimized ? 'Expand Shelter Details' : 'Minimize to View Full Map'}
                  aria-label={isSheetMinimized ? 'Expand Shelter Details' : 'Minimize to View Full Map'}
                >
                  {isSheetMinimized ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
              </div>

              <div style={{ marginTop: '4px' }}>
                <div className="shelter-sheet-title">
                  {bm ? selectedShelter.nameBm : selectedShelter.name}
                </div>
                {!isSheetMinimized && (
                  <div className="shelter-sheet-sub">
                    <div>{selectedShelter.address}</div>

                    {/* Clean Elevation Info Row */}
                    <div className="shelter-elevation-row tabular-mono">
                      <Mountain size={13} color="var(--brand-primary)" />
                      <span>
                        {Math.round(shelterElev)}m • {elevDiff}m {isLower
                          ? (bm ? 'lebih rendah daripada anda' : 'lower than you')
                          : (bm ? 'lebih tinggi daripada anda' : 'higher than you')}
                      </span>
                    </div>

                    {useGoogle && route && (
                      <div style={{ marginTop: 6, fontSize: 11.5, color: 'var(--advisory-text)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <AlertTriangle size={12} style={{ flexShrink: 0 }} />
                        <span>
                          {bm
                            ? 'Semak keadaan jalan banjir sebelum bergerak.'
                            : 'Check road conditions for standing water before moving.'}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {!isSheetMinimized && (
                <>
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
                          background: selectedShelter.capacityCurrent / selectedShelter.capacityTotal > 0.8 ? 'var(--advisory-badge)' : 'var(--safe-accent)'
                        }}
                      />
                    </div>
                  </div>

                  {/* Crisp Amenity Chips (bg-slate-100 text-slate-700) */}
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
                </>
              )}

              <div className="shelter-action-grid" style={{ marginTop: isSheetMinimized ? '8px' : '6px' }}>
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
            </div>
          </>
        )}
      </div>
    </div>
  );
};
