import React, { useEffect, useRef, useState } from 'react';
import type { ScenarioData, ShelterInfo } from '../types';
import { loadGoogleMaps, fetchWalkRoute } from '../services/googleMaps';
import { toLatLng } from '../data/geo';

export interface RouteInfo {
  meters: number;
  seconds: number;
}

interface Props {
  scenario: ScenarioData;
  userGrid: { x: number; y: number };
  userLocation?: { lat: number; lon: number } | null;
  isGpsLocked?: boolean;
  selectedShelter: ShelterInfo;
  filter: 'all' | 'hazards' | 'shelters';
  language: 'en' | 'bm';
  recenterSignal: number;
  zoomInSignal: number;
  zoomOutSignal: number;
  youAreHere: string;
  onSelectShelter: (s: ShelterInfo) => void;
  onRoute: (r: RouteInfo | null) => void;
  onElevation: (shelterM: number | null, userM: number | null) => void;
  onFail: (reason: string) => void;
  onMapTap?: () => void;
}

type MapKind = 'roadmap' | 'terrain' | 'hybrid';

const LABELS = {
  en: { roadmap: 'Map', terrain: 'Terrain', hybrid: 'Satellite', traffic: 'Traffic' },
  bm: { roadmap: 'Peta', terrain: 'Rupa Bumi', hybrid: 'Satelit', traffic: 'Trafik' }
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
  selectedShelter,
  filter,
  language,
  recenterSignal,
  zoomInSignal,
  zoomOutSignal,
  youAreHere,
  onSelectShelter,
  onRoute,
  onElevation,
  onFail,
  onMapTap
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const trafficRef = useRef<google.maps.TrafficLayer | null>(null);
  const onMapTapRef = useRef(onMapTap);
  onMapTapRef.current = onMapTap;
  const [ready, setReady] = useState(false);
  const [mapKind, setMapKind] = useState<MapKind>('roadmap');
  const [traffic, setTraffic] = useState(false);

  const userPos = isGpsLocked && userLocation
    ? { lat: userLocation.lat, lng: userLocation.lon }
    : scenario.isLive
      ? { lat: scenario.lat, lng: scenario.lon }
      : toLatLng(scenario, userGrid.x, userGrid.y);

  // 1. Initialize Google Map instance once
  useEffect(() => {
    let cancelled = false;
    const w = window as unknown as { gm_authFailure?: () => void };
    const prevAuthFailure = w.gm_authFailure;
    w.gm_authFailure = () => {
      prevAuthFailure?.();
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
          // Fallback to standard Marker if AdvancedMarker library unavailable
        }
        try {
          await google.maps.importLibrary('geometry');
        } catch {
          // Fallback to direct path if geometry library unavailable
        }
        if (cancelled || !hostRef.current) return;

        const map = new Map(hostRef.current, {
          center: userPos,
          zoom: 15,
          mapId: 'DEMO_MAP_ID',
          disableDefaultUI: true,
          zoomControl: false,
          gestureHandling: 'greedy',
          clickableIcons: false
        });
        map.addListener('click', () => {
          onMapTapRef.current?.();
        });
        mapRef.current = map;
        setReady(true);
      } catch (e) {
        const reason = e instanceof Error ? e.message : 'unknown';
        console.warn('[GoogleMapView] Falling back to OpenStreetMap interactive map:', reason);
        onFail(reason);
      }
    })();
    return () => {
      cancelled = true;
      w.gm_authFailure = prevAuthFailure;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Map type (Map / Terrain / Satellite) + live Traffic layer toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    map.setMapTypeId(mapKind);
    if (!trafficRef.current) {
      trafficRef.current = new google.maps.TrafficLayer();
    }
    trafficRef.current.setMap(traffic ? map : null);
  }, [ready, mapKind, traffic]);

  // 3. Pan when live coordinates / GPS lock change
  useEffect(() => {
    if (!ready || !mapRef.current) return;
    mapRef.current.panTo(userPos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, scenario.id, scenario.lat, scenario.lon, userPos.lat, userPos.lng]);

  // 3a. Explicit recenter tap
  useEffect(() => {
    if (!ready || !mapRef.current || recenterSignal === 0) return;
    mapRef.current.panTo(userPos);
    mapRef.current.setZoom(15);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, recenterSignal]);

  // 3b. Respond to toolbar + / - zoom controls relative to current zoom
  useEffect(() => {
    if (!ready || !mapRef.current || zoomInSignal === 0) return;
    const current = mapRef.current.getZoom() ?? 15;
    mapRef.current.setZoom(Math.min(20, current + 1));
  }, [ready, zoomInSignal]);

  useEffect(() => {
    if (!ready || !mapRef.current || zoomOutSignal === 0) return;
    const current = mapRef.current.getZoom() ?? 15;
    mapRef.current.setZoom(Math.max(5, current - 1));
  }, [ready, zoomOutSignal]);

  // 4. Render shelter markers & user GPS marker (AdvancedMarkerElement with classic Marker fallback)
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

    // User GPS Marker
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
        const meClassic = new google.maps.Marker({
          map,
          position: userPos,
          title: youAreHere,
          zIndex: 20
        });
        cleanups.push(() => {
          meClassic.setMap(null);
        });
      }
    } else {
      const meClassic = new google.maps.Marker({
        map,
        position: userPos,
        title: youAreHere,
        zIndex: 20
      });
      cleanups.push(() => {
        meClassic.setMap(null);
      });
    }

    return () => cleanups.forEach(fn => fn());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, scenario, filter, selectedShelter.id, language, youAreHere, userPos.lat, userPos.lng]);

  // 5. Walking route polyline + elevation telemetry to selected shelter
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !selectedShelter) return;
    let cancelled = false;
    let line: google.maps.Polyline | null = null;
    const dest = toLatLng(scenario, selectedShelter.coords.x, selectedShelter.coords.y, selectedShelter.lat, selectedShelter.lon);
    const routeColor = getVar('--map-route') || getVar('--safe-accent');

    fetchWalkRoute(userPos, dest)
      .then(r => {
        if (cancelled) return;
        const decodedPath =
          r.path && r.path.length > 0
            ? r.path
            : r.encodedPolyline && google.maps.geometry?.encoding
              ? google.maps.geometry.encoding.decodePath(r.encodedPolyline)
              : [userPos, dest];

        line = new google.maps.Polyline({
          map,
          path: decodedPath,
          strokeColor: routeColor,
          strokeWeight: 5,
          strokeOpacity: 0.92
        });
        onRoute({ meters: r.meters, seconds: r.seconds });
      })
      .catch(() => {
        if (!cancelled) onRoute(null);
      });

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
        <div className="map-layer-pills-bar" style={{ zIndex: 5 }}>
          {(['roadmap', 'terrain', 'hybrid'] as MapKind[]).map(k => (
            <button
              key={k}
              type="button"
              className={`map-floating-layer-pill ${mapKind === k ? 'active' : ''}`}
              onClick={() => setMapKind(k)}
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
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            color: 'var(--text-muted)',
            fontSize: 13,
            fontWeight: 600
          }}
        >
          {language === 'bm' ? 'Memuatkan Google Maps…' : 'Loading Google Maps…'}
        </div>
      )}
    </>
  );
};
