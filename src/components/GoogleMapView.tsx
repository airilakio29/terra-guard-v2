import React, { useEffect, useRef, useState } from 'react';
import type { ScenarioData, ShelterInfo } from '../types';
import { loadGoogleMaps, fetchWalkRoute } from '../services/googleMaps';
import { toLatLng, type ResolvedShelterRoute } from '../data/geo';

export interface RouteInfo {
  meters: number;
  seconds: number;
}

export type MapLayerChoice = 'auto' | 'roadmap' | 'dark' | 'terrain' | 'hybrid';

interface Props {
  scenario: ScenarioData;
  userGrid: { x: number; y: number };
  userLocation?: { lat: number; lon: number } | null;
  isGpsLocked?: boolean;
  isDarkTheme: boolean;
  mapLayerOverride: MapLayerChoice;
  onMapLayerChange: (layer: MapLayerChoice) => void;
  selectedShelter: ShelterInfo;
  cachedRoute?: ResolvedShelterRoute | null;
  filter: 'all' | 'hazards' | 'shelters';
  language: 'en' | 'bm';
  recenterSignal: number;
  zoomInSignal: number;
  zoomOutSignal: number;
  youAreHere: string;
  onSelectShelter: (s: ShelterInfo) => void;
  onMapTap?: () => void;
  onRoute: (r: RouteInfo | null) => void;
  onRouteResolved?: (route: ResolvedShelterRoute) => void;
  onElevation: (shelterM: number | null, userM: number | null) => void;
  onFail: (reason: string) => void;
}

type ActiveLayerId = 'roadmap' | 'dark' | 'terrain' | 'hybrid';

const LABELS = {
  en: { roadmap: 'Map', dark: 'Dark', terrain: 'Terrain', hybrid: 'Satellite', traffic: 'Traffic' },
  bm: { roadmap: 'Peta', dark: 'Gelap', terrain: 'Rupa Bumi', hybrid: 'Satelit', traffic: 'Trafik' }
};

const getVar = (name: string, fallback = '') => {
  if (typeof window === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
};

const pill = (text: string, bg: string, fg: string, border = 'var(--border-subtle)') => {
  const el = document.createElement('div');
  el.textContent = text;
  el.style.cssText = `background:${bg};color:${fg};border:1px solid ${border};border-radius:var(--radius-full);padding:4px 10px;font:700 11px system-ui,sans-serif;white-space:nowrap;box-shadow:var(--shadow-md);cursor:pointer;`;
  return el;
};

export const GoogleMapView: React.FC<Props> = ({
  scenario,
  userGrid,
  userLocation,
  isGpsLocked,
  isDarkTheme,
  mapLayerOverride,
  onMapLayerChange,
  selectedShelter,
  cachedRoute,
  filter,
  language,
  recenterSignal,
  zoomInSignal,
  zoomOutSignal,
  youAreHere,
  onSelectShelter,
  onMapTap,
  onRoute,
  onRouteResolved,
  onElevation,
  onFail
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const trafficRef = useRef<google.maps.TrafficLayer | null>(null);
  const [ready, setReady] = useState(false);
  const [traffic, setTraffic] = useState(false);
  const onMapTapRef = useRef(onMapTap);
  onMapTapRef.current = onMapTap;

  const activeLayer: ActiveLayerId =
    mapLayerOverride === 'auto' ? (isDarkTheme ? 'dark' : 'roadmap') : mapLayerOverride;
  const effectiveDarkScheme = activeLayer === 'dark';
  const effectiveMapType: 'roadmap' | 'terrain' | 'hybrid' =
    activeLayer === 'terrain' ? 'terrain' : activeLayer === 'hybrid' ? 'hybrid' : 'roadmap';

  const userPos = isGpsLocked && userLocation
    ? { lat: userLocation.lat, lng: userLocation.lon }
    : scenario.isLive
      ? { lat: scenario.lat, lng: scenario.lon }
      : toLatLng(scenario, userGrid.x, userGrid.y);

  // 1. Initialize Google Map instance with automatic auth-failure fallback to Leaflet
  useEffect(() => {
    let cancelled = false;
    setReady(false);

    const w = window as unknown as { gm_authFailure?: () => void };
    const prevAuthFailure = w.gm_authFailure;
    w.gm_authFailure = () => {
      if (!cancelled) {
        onFail('auth-failure');
      }
    };

    (async () => {
      try {
        await loadGoogleMaps();
        const { Map } = (await google.maps.importLibrary('maps')) as google.maps.MapsLibrary;
        try {
          await google.maps.importLibrary('marker');
        } catch {
          // Fallback to classic Marker
        }
        try {
          await google.maps.importLibrary('geometry');
        } catch {
          // Pure-TS decoder fallback
        }
        if (cancelled || !hostRef.current) return;

        hostRef.current.innerHTML = '';
        const options: google.maps.MapOptions & { colorScheme?: string } = {
          center: userPos,
          zoom: 15,
          mapId: 'DEMO_MAP_ID',
          mapTypeId: effectiveMapType,
          colorScheme: effectiveDarkScheme ? 'DARK' : 'LIGHT',
          disableDefaultUI: true,
          zoomControl: false,
          gestureHandling: 'greedy',
          clickableIcons: false
        };

        const map = new Map(hostRef.current, options);
        map.addListener('click', () => {
          onMapTapRef.current?.();
        });
        mapRef.current = map;
        trafficRef.current = null;
        setReady(true);
      } catch (e) {
        const reason = e instanceof Error ? e.message : 'unknown';
        console.warn('[GoogleMapView] Falling back to interactive Leaflet map:', reason);
        onFail(reason);
      }
    })();

    return () => {
      cancelled = true;
      mapRef.current = null;
      trafficRef.current = null;
      w.gm_authFailure = prevAuthFailure;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveDarkScheme]);

  // 2. Map type (Map / Terrain / Satellite) + live Traffic layer toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    map.setMapTypeId(effectiveMapType);
    if (!trafficRef.current) {
      trafficRef.current = new google.maps.TrafficLayer();
    }
    trafficRef.current.setMap(traffic ? map : null);
  }, [ready, effectiveMapType, traffic]);

  // 3. Recenter when live coordinates / GPS lock change or user taps Recenter
  useEffect(() => {
    if (!ready || !mapRef.current) return;
    mapRef.current.panTo(userPos);
    mapRef.current.setZoom(15);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, scenario.id, scenario.lat, scenario.lon, userPos.lat, userPos.lng, recenterSignal]);

  // 3b. Respond to floating + / - zoom controls relative to current zoom
  useEffect(() => {
    if (!ready || !mapRef.current || zoomInSignal === 0) return;
    const curr = mapRef.current.getZoom() ?? 15;
    mapRef.current.setZoom(Math.min(20, curr + 1));
  }, [ready, zoomInSignal]);

  useEffect(() => {
    if (!ready || !mapRef.current || zoomOutSignal === 0) return;
    const curr = mapRef.current.getZoom() ?? 15;
    mapRef.current.setZoom(Math.max(10, curr - 1));
  }, [ready, zoomOutSignal]);

  // 4. Render shelter markers & user GPS marker
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const cleanups: (() => void)[] = [];

    const safeColor = getVar('--safe-accent');
    const brandColor = getVar('--brand-primary');
    const hasAdvancedMarker = Boolean(google.maps.marker?.AdvancedMarkerElement);

    if (filter === 'all' || filter === 'shelters') {
      scenario.shelters.forEach(s => {
        const sel = s.id === selectedShelter.id;
        const pos = toLatLng(scenario, s.coords.x, s.coords.y, s.lat, s.lon);
        const shortName = s.name.length > 20 ? s.name.slice(0, 18) + '…' : s.name;

        if (hasAdvancedMarker) {
          try {
            const m = new google.maps.marker.AdvancedMarkerElement({
              map,
              position: pos,
              content: pill(
                `${shortName} (${s.capacityCurrent}/${s.capacityTotal})`,
                sel ? brandColor : safeColor,
                'var(--on-vivid)',
                'var(--on-vivid)'
              ),
              title: `${s.name} (${s.capacityCurrent}/${s.capacityTotal} cap)`,
              zIndex: sel ? 10 : 2
            });
            m.addListener('gmp-click', () => onSelectShelter(s));
            cleanups.push(() => {
              m.map = null;
            });
            return;
          } catch {
            // Fall through to standard Marker
          }
        }

        const classicMarker = new google.maps.Marker({
          map,
          position: pos,
          title: `${s.name} (${s.capacityCurrent}/${s.capacityTotal})`,
          label: {
            text: shortName,
            color: getVar('--on-vivid'),
            fontWeight: '700',
            fontSize: '11px'
          },
          zIndex: sel ? 10 : 2
        });
        const listener = classicMarker.addListener('click', () => onSelectShelter(s));
        cleanups.push(() => {
          listener.remove();
          classicMarker.setMap(null);
        });
      });
    }

    if (hasAdvancedMarker) {
      try {
        const me = new google.maps.marker.AdvancedMarkerElement({
          map,
          position: userPos,
          content: pill(youAreHere, 'var(--text-primary)', 'var(--text-inverse)', brandColor),
          zIndex: 20
        });
        cleanups.push(() => {
          me.map = null;
        });
      } catch {
        const meClassic = new google.maps.Marker({ map, position: userPos, title: youAreHere, zIndex: 20 });
        cleanups.push(() => meClassic.setMap(null));
      }
    } else {
      const meClassic = new google.maps.Marker({ map, position: userPos, title: youAreHere, zIndex: 20 });
      cleanups.push(() => meClassic.setMap(null));
    }

    return () => cleanups.forEach(fn => fn());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, scenario, filter, selectedShelter.id, language, youAreHere, userPos.lat, userPos.lng]);

  // 5. Walking route polyline + elevation telemetry
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !selectedShelter) return;
    let cancelled = false;
    let line: google.maps.Polyline | null = null;
    const dest = toLatLng(scenario, selectedShelter.coords.x, selectedShelter.coords.y, selectedShelter.lat, selectedShelter.lon);
    const routeColor = getVar('--map-route') || getVar('--safe-accent');
    const originKey = `${userPos.lat.toFixed(4)},${userPos.lng.toFixed(4)}`;

    const renderPolyline = (path: { lat: number; lng: number }[]) => {
      line = new google.maps.Polyline({
        map,
        path,
        strokeColor: routeColor,
        strokeWeight: 5,
        strokeOpacity: 0.92
      });
    };

    if (cachedRoute && cachedRoute.shelterId === selectedShelter.id && cachedRoute.originKey === originKey && cachedRoute.path.length >= 2) {
      renderPolyline(cachedRoute.path);
      onRoute({ meters: cachedRoute.meters, seconds: cachedRoute.walkMinutes * 60 });
    } else {
      fetchWalkRoute(userPos, dest)
        .then(r => {
          if (cancelled) return;
          const decodedPath = r.path.length > 0 ? r.path : [userPos, dest];
          renderPolyline(decodedPath);
          onRoute({ meters: r.meters, seconds: r.seconds });
          onRouteResolved?.({
            shelterId: selectedShelter.id,
            originKey,
            meters: r.meters,
            distanceKm: r.distanceKm,
            walkMinutes: r.walkMinutes,
            driveMinutes: r.driveMinutes,
            path: decodedPath,
            isRoadRoute: r.isRoadRoute
          });
        })
        .catch(() => {
          if (!cancelled) onRoute(null);
        });
    }

    google.maps
      .importLibrary('elevation')
      .then(lib => {
        const { ElevationService } = lib as google.maps.ElevationLibrary;
        return new ElevationService().getElevationForLocations({ locations: [dest, userPos] });
      })
      .then(res => {
        if (!cancelled) {
          onElevation(res.results?.[0]?.elevation ?? null, res.results?.[1]?.elevation ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) onElevation(null, null);
      });

    return () => {
      cancelled = true;
      line?.setMap(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, scenario.id, scenario.lat, scenario.lon, selectedShelter.id, userPos.lat, userPos.lng]);

  const L = LABELS[language];

  return (
    <>
      <div ref={hostRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      {ready && (
        <div className="map-layer-pills-bar" style={{ zIndex: 450 }}>
          {(['roadmap', 'dark', 'terrain', 'hybrid'] as ActiveLayerId[]).map(k => (
            <button
              key={k}
              type="button"
              className={`map-floating-layer-pill ${activeLayer === k ? 'active' : ''}`}
              onClick={() => onMapLayerChange(k)}
            >
              {L[k]}
            </button>
          ))}
          <button
            type="button"
            className={`map-floating-layer-pill ${traffic ? 'active' : ''}`}
            onClick={() => setTraffic(t => !t)}
          >
            {L.traffic}
          </button>
        </div>
      )}
      {!ready && (
        <div className="radar-map-skeleton" style={{ zIndex: 4 }}>
          <div className="radar-map-skeleton__pulse" />
          <div className="radar-map-skeleton__label">
            <span>{language === 'bm' ? 'Memuatkan Google Maps…' : 'Loading Google Maps…'}</span>
          </div>
        </div>
      )}
    </>
  );
};
