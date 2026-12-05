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
import { InteractiveMapView } from './InteractiveMapView';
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
    gpsAccuracyMeters,
    locationError,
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
        {useGoogle ? (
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
        ) : (
          <InteractiveMapView
            scenario={currentScenario}
            userGrid={userCoord}
            userLocation={userLocation}
            gpsAccuracyMeters={gpsAccuracyMeters}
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
            onRoute={setRoute}
            onRouteResolved={setShelterRoute}
            onMapTap={handleMapCanvasTap}
          />
        )}

        {/* Live Telemetry Floating Pill */}
        <div className="map-telemetry-floating-pill tabular-mono">
          <Radio size={11} color="var(--brand-primary)" />
          <span>{currentScenario.locationName}</span>
          {weather && (
            <span style={{ color: 'var(--brand-primary)', fontWeight: 800 }}>
              · IPU {weather.ipuIndex}
            </span>
          )}
        </div>

        {/* GPS Location Permission / Error Notice */}
        {locationError && (
          <div className="map-location-notice" role="status">
            <AlertTriangle size={13} style={{ flexShrink: 0 }} />
            <span>{locationError}</span>
          </div>
        )}

        {/* Sleek Floating Right-Edge Map Controls (+ / - / Recenter) cleanly above Bottom Sheet */}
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
