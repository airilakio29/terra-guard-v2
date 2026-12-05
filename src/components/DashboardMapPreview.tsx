import React, { useEffect, useRef, useState } from 'react';
import { Navigation, Compass } from 'lucide-react';
import type { ScenarioData, ShelterInfo } from '../types';
import { loadGoogleMaps, fetchWalkRoute } from '../services/googleMaps';
import { toLatLng, type ResolvedShelterRoute } from '../data/geo';

interface DashboardMapPreviewProps {
  scenario: ScenarioData;
  nearestShelter: ShelterInfo;
  userLocation: { lat: number; lon: number } | null;
  isGpsLocked: boolean;
  isDarkTheme: boolean;
  mapLayerOverride: 'auto' | 'roadmap' | 'dark' | 'terrain' | 'hybrid';
  cachedRoute?: ResolvedShelterRoute | null;
  onRouteResolved: (route: ResolvedShelterRoute) => void;
  distanceLabel: string;
  bm: boolean;
}

const getCssVar = (name: string, fallback = '') => {
  if (typeof window === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
};

const createUserDotElement = () => {
  const wrap = document.createElement('div');
  wrap.style.cssText =
    'width:16px;height:16px;border-radius:9999px;background:var(--map-user-pin);border:3px solid var(--bg-surface);box-shadow:0 0 0 4px var(--brand-glow), var(--shadow-md);';
  return wrap;
};

const createShelterBadgeElement = () => {
  const el = document.createElement('div');
  el.textContent = 'H';
  el.style.cssText =
    'width:26px;height:26px;border-radius:9999px;background:var(--map-shelter-pin);color:var(--on-vivid);border:2.5px solid var(--bg-surface);display:flex;align-items:center;justify-content:center;font:800 12px system-ui,sans-serif;box-shadow:var(--shadow-md);';
  return el;
};

export const DashboardMapPreview: React.FC<DashboardMapPreviewProps> = ({
  scenario,
  nearestShelter,
  userLocation,
  isGpsLocked,
  isDarkTheme,
  mapLayerOverride,
  cachedRoute,
  onRouteResolved,
  distanceLabel,
  bm
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const [mapState, setMapState] = useState<'loading' | 'ready' | 'offline'>('loading');

  const effectiveDark =
    mapLayerOverride === 'dark' || (mapLayerOverride === 'auto' && isDarkTheme);
  const effectiveMapType: 'roadmap' | 'terrain' | 'hybrid' =
    mapLayerOverride === 'terrain'
      ? 'terrain'
      : mapLayerOverride === 'hybrid'
        ? 'hybrid'
        : 'roadmap';

  const userPos =
    isGpsLocked && userLocation
      ? { lat: userLocation.lat, lng: userLocation.lon }
      : { lat: scenario.lat, lng: scenario.lon };

  const shelterPos = toLatLng(
    scenario,
    nearestShelter.coords.x,
    nearestShelter.coords.y,
    nearestShelter.lat,
    nearestShelter.lon
  );

  // Initialize non-interactive Google Map preview; rebuild cleanly when Light/Dark colorScheme flips
  useEffect(() => {
    let cancelled = false;
    setMapState('loading');

    (async () => {
      try {
        await loadGoogleMaps();
        const { Map } = (await google.maps.importLibrary('maps')) as google.maps.MapsLibrary;
        try {
          await google.maps.importLibrary('marker');
        } catch {
          // Classic Marker fallback
        }
        if (cancelled || !hostRef.current) return;

        hostRef.current.innerHTML = '';
        const mapOptions: google.maps.MapOptions & { colorScheme?: string } = {
          center: userPos,
          zoom: 14,
          mapId: 'DEMO_MAP_ID',
          mapTypeId: effectiveMapType,
          colorScheme: effectiveDark ? 'DARK' : 'LIGHT',
          disableDefaultUI: true,
          zoomControl: false,
          draggable: false,
          scrollwheel: false,
          disableDoubleClickZoom: true,
          gestureHandling: 'none',
          keyboardShortcuts: false,
          clickableIcons: false
        };

        const map = new Map(hostRef.current, mapOptions);
        mapRef.current = map;
        setMapState('ready');
      } catch {
        if (!cancelled) {
          setMapState('offline');
        }
      }
    })();

    return () => {
      cancelled = true;
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveDark]);

  // Update mapTypeId when switching between Map / Terrain / Satellite
  useEffect(() => {
    if (mapState !== 'ready' || !mapRef.current) return;
    mapRef.current.setMapTypeId(effectiveMapType);
  }, [mapState, effectiveMapType]);

  // Render markers, route polyline, and auto-fit bounds cleanly around user + nearest shelter
  useEffect(() => {
    const map = mapRef.current;
    if (mapState !== 'ready' || !map) return;

    let cancelled = false;
    const cleanups: (() => void)[] = [];
    const hasAdvanced = Boolean(google.maps.marker?.AdvancedMarkerElement);

    // 1. User marker
    if (hasAdvanced) {
      try {
        const userMarker = new google.maps.marker.AdvancedMarkerElement({
          map,
          position: userPos,
          content: createUserDotElement(),
          zIndex: 10
        });
        cleanups.push(() => {
          userMarker.map = null;
        });
      } catch {
        const classicUser = new google.maps.Marker({ map, position: userPos, zIndex: 10 });
        cleanups.push(() => classicUser.setMap(null));
      }
    } else {
      const classicUser = new google.maps.Marker({ map, position: userPos, zIndex: 10 });
      cleanups.push(() => classicUser.setMap(null));
    }

    // 2. Nearest shelter marker
    if (hasAdvanced) {
      try {
        const shelterMarker = new google.maps.marker.AdvancedMarkerElement({
          map,
          position: shelterPos,
          content: createShelterBadgeElement(),
          zIndex: 15
        });
        cleanups.push(() => {
          shelterMarker.map = null;
        });
      } catch {
        const classicShelter = new google.maps.Marker({ map, position: shelterPos, zIndex: 15 });
        cleanups.push(() => classicShelter.setMap(null));
      }
    } else {
      const classicShelter = new google.maps.Marker({ map, position: shelterPos, zIndex: 15 });
      cleanups.push(() => classicShelter.setMap(null));
    }

    // 3. Fit bounds around user + shelter + route points
    const fitToPoints = (pts: { lat: number; lng: number }[]) => {
      if (cancelled || !mapRef.current) return;
      const bounds = new google.maps.LatLngBounds();
      pts.forEach(p => bounds.extend(p));
      mapRef.current.fitBounds(bounds, { top: 28, right: 36, bottom: 44, left: 36 });
      const idleListener = google.maps.event.addListenerOnce(mapRef.current, 'idle', () => {
        const currentZoom = mapRef.current?.getZoom();
        if (typeof currentZoom === 'number' && currentZoom > 16) {
          mapRef.current?.setZoom(16);
        }
      });
      cleanups.push(() => google.maps.event.removeListener(idleListener));
    };

    fitToPoints([userPos, shelterPos]);

    // 4. Draw route polyline (using cached route or fetching & caching)
    const routeColor = getCssVar('--map-route') || getCssVar('--safe-accent');
    let polyline: google.maps.Polyline | null = null;
    const originKey = `${userPos.lat.toFixed(4)},${userPos.lng.toFixed(4)}`;

    const drawRoute = (path: { lat: number; lng: number }[]) => {
      if (cancelled || !mapRef.current) return;
      polyline = new google.maps.Polyline({
        map: mapRef.current,
        path,
        strokeColor: routeColor,
        strokeWeight: 4.5,
        strokeOpacity: 0.92
      });
      fitToPoints([userPos, shelterPos, ...path]);
    };

    if (cachedRoute && cachedRoute.shelterId === nearestShelter.id && cachedRoute.originKey === originKey && cachedRoute.path.length >= 2) {
      drawRoute(cachedRoute.path);
    } else {
      fetchWalkRoute(userPos, shelterPos)
        .then(r => {
          if (cancelled) return;
          drawRoute(r.path);
          onRouteResolved({
            shelterId: nearestShelter.id,
            originKey,
            meters: r.meters,
            distanceKm: r.distanceKm,
            walkMinutes: r.walkMinutes,
            driveMinutes: r.driveMinutes,
            path: r.path,
            isRoadRoute: r.isRoadRoute
          });
        })
        .catch(() => {
          // Still cleanly framed with markers
        });
    }

    return () => {
      cancelled = true;
      polyline?.setMap(null);
      cleanups.forEach(fn => fn());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mapState,
    scenario.id,
    scenario.lat,
    scenario.lon,
    nearestShelter.id,
    userPos.lat,
    userPos.lng
  ]);

  return (
    <div className="radar-viewport radar-viewport--live">
      {/* Real non-interactive live Google Map canvas (pointer-events: none prevents scroll trapping) */}
      <div
        ref={hostRef}
        className="radar-map-canvas"
        aria-hidden="true"
      />

      {/* Graceful themed skeleton loader while initializing or when offline (NO cartoon SVG grid) */}
      {mapState !== 'ready' && (
        <div className="radar-map-skeleton" aria-hidden="true">
          <div className="radar-map-skeleton__pulse" />
          <div className="radar-map-skeleton__label">
            <Compass size={15} className={mapState === 'loading' ? 'spin-icon' : ''} />
            <span>
              {mapState === 'loading'
                ? bm
                  ? 'Memuatkan peta langsung…'
                  : 'Loading live map preview…'
                : bm
                  ? 'Peta luar talian — ketik untuk buka butiran PPS'
                  : 'Offline preview — tap to open shelter map'}
            </span>
          </div>
        </div>
      )}

      {/* Floating Glassmorphic Overlay Pill (Bottom-Left) */}
      <div className="radar-hud-pill radar-hud-pill--left radar-hud-pill--glass tabular-mono">
        <Navigation size={11} color="var(--safe-accent)" />
        <span>{distanceLabel}</span>
      </div>
    </div>
  );
};
