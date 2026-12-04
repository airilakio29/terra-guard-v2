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
import { InteractiveMapView } from './InteractiveMapView';
import { hasGoogleKey, resolveGoogleMapsKey } from '../services/googleMaps';
import { getShelterMetrics } from '../data/geo';

export const MapScreen: React.FC = () => {
  const {
    language,
    currentScenario,
    selectedShelter,
    setSelectedShelter,
    userLocation,
    gpsAccuracyMeters,
    locationError,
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
  const [zoomInSignal, setZoomInSignal] = useState<number>(0);
  const [zoomOutSignal, setZoomOutSignal] = useState<number>(0);
  const [isSheetMinimized, setIsSheetMinimized] = useState<boolean>(true);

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
    setZoomInSignal(n => n + 1);
  };

  const handleZoomOut = () => {
    setZoomOutSignal(n => n + 1);
  };

  const handleRecenter = () => {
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
        </div>
      </div>

      {/* 2. Hero Interactive Map Viewport */}
      <div className="map-viewport-frame">
        {useGoogle ? (
          <GoogleMapView
            scenario={currentScenario}
            userGrid={userCoord}
            userLocation={userLocation}
            isGpsLocked={isGpsLocked}
            selectedShelter={selectedShelter}
            filter={filter}
            language={language}
            recenterSignal={recenterSignal}
            zoomInSignal={zoomInSignal}
            zoomOutSignal={zoomOutSignal}
            youAreHere={t.youAreHere}
            onSelectShelter={handleShelterClick}
            onRoute={setRoute}
            onElevation={(shelter, user) => {
              if (shelter !== null && user !== null) {
                setElevation({ shelter, user });
              }
            }}
            onFail={setGoogleError}
            onMapTap={() => setIsSheetMinimized(true)}
          />
        ) : (
          <InteractiveMapView
            scenario={currentScenario}
            userGrid={userCoord}
            userLocation={userLocation}
            gpsAccuracyMeters={gpsAccuracyMeters}
            isGpsLocked={isGpsLocked}
            selectedShelter={selectedShelter}
            filter={filter}
            language={language}
            recenterSignal={recenterSignal}
            zoomInSignal={zoomInSignal}
            zoomOutSignal={zoomOutSignal}
            youAreHere={t.youAreHere}
            onSelectShelter={handleShelterClick}
            onRoute={setRoute}
            onMapTap={() => setIsSheetMinimized(true)}
          />
        )}

        {/* Live Telemetry Badge */}
        <div className="map-telemetry-floating-pill tabular-mono">
          <Radio size={11} color="var(--brand-primary)" />
          <span>{currentScenario.locationName}</span>
          {weather && (
            <span style={{ color: 'var(--brand-primary)', fontWeight: 800 }}>
              · IPU {weather.ipuIndex}
            </span>
          )}
        </div>

        {/* Non-blocking GPS / Location Feedback Pill */}
        {locationError && (
          <div className="map-location-notice" role="status">
            <AlertTriangle size={13} style={{ flexShrink: 0 }} />
            <span>{locationError}</span>
          </div>
        )}

        {/* 3. Floating Shelter Bottom Sheet (non-blocking so user can always pan & zoom the map) */}
        {selectedShelter && metrics && (
          <>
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
                    {route ? (route.meters / 1000).toFixed(2) : metrics.distanceKm} km •{' '}
                    {route ? Math.max(1, Math.round(route.seconds / 60)) : metrics.walkMinutes} {t.walkMin}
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

                    {route && (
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
