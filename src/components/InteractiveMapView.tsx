import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { ScenarioData, ShelterInfo } from '../types';
import {
  toLatLng,
  computeWalkingMinutes,
  computeDrivingMinutes,
  type ResolvedShelterRoute
} from '../data/geo';
import type { RouteInfo, MapLayerChoice } from './GoogleMapView';

interface Props {
  scenario: ScenarioData;
  userGrid: { x: number; y: number };
  userLocation?: { lat: number; lon: number } | null;
  gpsAccuracyMeters?: number | null;
  isGpsLocked?: boolean;
  isDarkTheme: boolean;
  mapLayerOverride: MapLayerChoice;
  onMapLayerChange: (layer: MapLayerChoice) => void;
  selectedShelter: ShelterInfo | null;
  cachedRoute?: ResolvedShelterRoute | null;
  filter: 'all' | 'hazards' | 'shelters';
  language: 'en' | 'bm';
  recenterSignal: number;
  zoomInSignal: number;
  zoomOutSignal: number;
  youAreHere: string;
  onSelectShelter: (s: ShelterInfo) => void;
  onRoute: (r: RouteInfo | null) => void;
  onRouteResolved?: (route: ResolvedShelterRoute) => void;
  onMapTap?: () => void;
}

type ActiveLayerId = 'roadmap' | 'dark' | 'terrain' | 'hybrid';

const LABELS: Record<'en' | 'bm', Record<ActiveLayerId, string>> = {
  en: { roadmap: 'Map', dark: 'Dark', terrain: 'Terrain', hybrid: 'Satellite' },
  bm: { roadmap: 'Peta', dark: 'Gelap', terrain: 'Rupa Bumi', hybrid: 'Satelit' }
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getCssVar(name: string): string {
  if (typeof window === 'undefined') return '';
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function haversineMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Fetches road geometry via OSRM and ALWAYS derives walking ETA from actual routed
 * distance at a realistic 4.8 km/h walking speed (never trusting demo-server car durations).
 */
export async function fetchOsrmWalkRoute(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
): Promise<{
  path: { lat: number; lng: number }[];
  meters: number;
  distanceKm: number;
  walkMinutes: number;
  driveMinutes: number;
  isRoadRoute: boolean;
}> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    const url = `https://router.project-osrm.org/route/v1/foot/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const route = data?.routes?.[0];
      const coords: [number, number][] | undefined = route?.geometry?.coordinates;
      if (route && Array.isArray(coords) && coords.length >= 2) {
        const meters = Math.max(50, Math.round(route.distance ?? haversineMeters(from, to)));
        const distanceKm = Math.round((meters / 1000) * 100) / 100;
        return {
          path: coords.map(([lon, lat]) => ({ lat, lng: lon })),
          meters,
          distanceKm,
          walkMinutes: computeWalkingMinutes(distanceKm),
          driveMinutes: computeDrivingMinutes(distanceKm),
          isRoadRoute: true
        };
      }
    }
  } catch {
    // Graceful geometric fallback below when offline or rate-limited
  }

  const directMeters = haversineMeters(from, to);
  const meters = Math.max(50, Math.round(directMeters * 1.2));
  const distanceKm = Math.round((meters / 1000) * 100) / 100;
  const midLat = (from.lat + to.lat) / 2 + (to.lng - from.lng) * 0.08;
  const midLng = (from.lng + to.lng) / 2 - (to.lat - from.lat) * 0.08;
  return {
    path: [from, { lat: midLat, lng: midLng }, to],
    meters,
    distanceKm,
    walkMinutes: computeWalkingMinutes(distanceKm),
    driveMinutes: computeDrivingMinutes(distanceKm),
    isRoadRoute: false
  };
}

export const InteractiveMapView: React.FC<Props> = ({
  scenario,
  userGrid,
  userLocation,
  gpsAccuracyMeters,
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
  onRoute,
  onRouteResolved,
  onMapTap
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const overlaysGroupRef = useRef<L.LayerGroup | null>(null);
  const routeGroupRef = useRef<L.LayerGroup | null>(null);
  const lastCenteredPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const onMapTapRef = useRef(onMapTap);
  onMapTapRef.current = onMapTap;

  // Auto-sync map style to Dark when Monsoon Slate is active unless user picked Satellite/Terrain
  const activeLayer: ActiveLayerId =
    mapLayerOverride === 'auto' ? (isDarkTheme ? 'dark' : 'roadmap') : mapLayerOverride;

  const userPos = isGpsLocked && userLocation
    ? { lat: userLocation.lat, lng: userLocation.lon }
    : scenario.isLive
      ? { lat: scenario.lat, lng: scenario.lon }
      : toLatLng(scenario, userGrid.x, userGrid.y);

  // 1. Initialize interactive Leaflet map once
  useEffect(() => {
    const el = hostRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [userPos.lat, userPos.lng],
      zoom: 15,
      minZoom: 5,
      maxZoom: 19,
      zoomControl: false,
      attributionControl: true,
      dragging: true,
      touchZoom: true,
      scrollWheelZoom: true,
      doubleClickZoom: true,
      boxZoom: true,
      keyboard: true
    });

    map.attributionControl.setPrefix(false);
    map.on('click', () => {
      onMapTapRef.current?.();
    });

    baseLayerGroupRef.current = L.layerGroup().addTo(map);
    overlaysGroupRef.current = L.layerGroup().addTo(map);
    routeGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    lastCenteredPosRef.current = { lat: userPos.lat, lng: userPos.lng };

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(el);

    const rafId = window.requestAnimationFrame(() => {
      map.invalidateSize({ animate: false });
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      baseLayerGroupRef.current = null;
      overlaysGroupRef.current = null;
      routeGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Swap 100% keyless Esri ArcGIS tile layers when layer pill or theme changes
  useEffect(() => {
    const group = baseLayerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (activeLayer === 'dark') {
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        maxNativeZoom: 16,
        attribution: '&copy; Esri'
      }).addTo(group);
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        maxNativeZoom: 16
      }).addTo(group);
    } else if (activeLayer === 'roadmap') {
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        maxNativeZoom: 18,
        attribution: '&copy; Esri'
      }).addTo(group);
    } else if (activeLayer === 'terrain') {
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        maxNativeZoom: 18,
        attribution: '&copy; Esri'
      }).addTo(group);
    } else if (activeLayer === 'hybrid') {
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        maxNativeZoom: 18,
        attribution: '&copy; Esri'
      }).addTo(group);
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        maxNativeZoom: 18,
        opacity: 0.78
      }).addTo(group);
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        maxNativeZoom: 18,
        opacity: 0.9
      }).addTo(group);
    }
  }, [activeLayer]);

  // 3. Fly to new GPS/searched coordinates when location meaningfully changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const nextPos = { lat: userPos.lat, lng: userPos.lng };
    const prev = lastCenteredPosRef.current;
    if (!prev || haversineMeters(prev, nextPos) > 15) {
      map.flyTo([nextPos.lat, nextPos.lng], Math.max(map.getZoom(), 15), { duration: 0.75 });
      lastCenteredPosRef.current = nextPos;
    }
  }, [userPos.lat, userPos.lng]);

  // 3b. Explicit Recenter / GPS tap button
  useEffect(() => {
    const map = mapRef.current;
    if (!map || recenterSignal === 0) return;
    map.flyTo([userPos.lat, userPos.lng], 15, { duration: 0.65 });
    lastCenteredPosRef.current = { lat: userPos.lat, lng: userPos.lng };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterSignal]);

  // 3c. Incremental + / - zoom controls from current map zoom
  useEffect(() => {
    const map = mapRef.current;
    if (!map || zoomInSignal === 0) return;
    map.zoomIn(1, { animate: true });
  }, [zoomInSignal]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || zoomOutSignal === 0) return;
    map.zoomOut(1, { animate: true });
  }, [zoomOutSignal]);

  // 4. Render user GPS marker, accuracy ring, hazard zones, and shelter pins
  useEffect(() => {
    const group = overlaysGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const userPinColor = getCssVar('--map-user-pin');
    const dangerColor = getCssVar('--danger-accent');
    const advisoryColor = getCssVar('--advisory-accent');

    if (isGpsLocked && typeof gpsAccuracyMeters === 'number' && gpsAccuracyMeters > 5 && gpsAccuracyMeters <= 2500) {
      L.circle([userPos.lat, userPos.lng], {
        radius: gpsAccuracyMeters,
        color: userPinColor,
        weight: 1.5,
        opacity: 0.55,
        fillColor: userPinColor,
        fillOpacity: 0.14,
        interactive: false
      }).addTo(group);
    }

    if (filter === 'all' || filter === 'hazards') {
      scenario.hazards.forEach(h => {
        const pos = toLatLng(scenario, h.coords.x, h.coords.y, h.lat, h.lon);
        const hColor = h.severity === 'danger' ? dangerColor : advisoryColor;
        const circle = L.circle([pos.lat, pos.lng], {
          radius: Math.max(180, h.coords.radius * 18),
          color: hColor,
          weight: 2,
          fillColor: hColor,
          fillOpacity: 0.18
        });
        circle.bindTooltip(escapeHtml(language === 'bm' ? h.titleBm : h.title), { direction: 'top' });
        circle.addTo(group);
      });
    }

    if (filter === 'all' || filter === 'shelters') {
      scenario.shelters.forEach(s => {
        const isSelected = selectedShelter?.id === s.id;
        const pos = toLatLng(scenario, s.coords.x, s.coords.y, s.lat, s.lon);
        const rawName = language === 'bm' ? s.nameBm : s.name;
        const shortName = rawName.length > 18 ? `${rawName.slice(0, 16)}…` : rawName;

        const icon = L.divIcon({
          className: 'terra-leaflet-icon-host',
          html: isSelected
            ? `
              <div class="terra-shelter-pin terra-shelter-pin--selected">
                <span class="terra-shelter-pin__badge">H</span>
                <span class="terra-shelter-pin__label">${escapeHtml(shortName)}</span>
              </div>
            `
            : `
              <div class="terra-shelter-pin terra-shelter-pin--compact" title="${escapeHtml(rawName)}">
                <span class="terra-shelter-pin__badge">H</span>
              </div>
            `,
          iconSize: [0, 0],
          iconAnchor: [0, 14]
        });

        const marker = L.marker([pos.lat, pos.lng], {
          icon,
          zIndexOffset: isSelected ? 600 : 200
        });
        if (!isSelected) {
          marker.bindTooltip(`${escapeHtml(rawName)} (${s.capacityCurrent}/${s.capacityTotal})`, {
            direction: 'top',
            offset: [0, -18]
          });
        }
        marker.on('click', ev => {
          L.DomEvent.stopPropagation(ev);
          onSelectShelter(s);
        });
        marker.addTo(group);
      });
    }

    const userIcon = L.divIcon({
      className: 'terra-leaflet-icon-host',
      html: `
        <div class="terra-user-pin">
          <div class="terra-user-pin__label">${escapeHtml(youAreHere)}</div>
          <div class="terra-user-pin__dot-wrap">
            <span class="terra-user-pin__pulse"></span>
            <span class="terra-user-pin__dot"></span>
          </div>
        </div>
      `,
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });

    L.marker([userPos.lat, userPos.lng], {
      icon: userIcon,
      zIndexOffset: 1000,
      interactive: false
    }).addTo(group);
  }, [
    scenario,
    filter,
    selectedShelter?.id,
    language,
    youAreHere,
    userPos.lat,
    userPos.lng,
    isGpsLocked,
    gpsAccuracyMeters,
    onSelectShelter
  ]);

  // 5. Render walking route polyline using realistic 4.8 km/h walking ETA & shared cache
  useEffect(() => {
    const group = routeGroupRef.current;
    if (!group || !selectedShelter) return;
    let cancelled = false;
    group.clearLayers();

    const dest = toLatLng(
      scenario,
      selectedShelter.coords.x,
      selectedShelter.coords.y,
      selectedShelter.lat,
      selectedShelter.lon
    );
    const routeColor = getCssVar('--map-route') || getCssVar('--safe-accent');
    const originKey = `${userPos.lat.toFixed(4)},${userPos.lng.toFixed(4)}`;

    const drawRoute = (path: { lat: number; lng: number }[], distanceKm: number, walkMinutes: number, meters: number) => {
      if (cancelled || !routeGroupRef.current) return;
      routeGroupRef.current.clearLayers();

      const latLngs: [number, number][] = path.map(p => [p.lat, p.lng]);
      L.polyline(latLngs, {
        color: routeColor,
        weight: 5,
        opacity: 0.92,
        dashArray: '8 6',
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false
      }).addTo(routeGroupRef.current);

      const midPoint = latLngs[Math.floor(latLngs.length / 2)] ?? latLngs[0];
      const badgeIcon = L.divIcon({
        className: 'terra-leaflet-icon-host',
        html: `<div class="terra-route-pill tabular-mono">${distanceKm.toFixed(2)} km • ${walkMinutes} ${language === 'bm' ? 'min jalan' : 'min walk'}</div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });
      L.marker(midPoint, {
        icon: badgeIcon,
        zIndexOffset: 450,
        interactive: false
      }).addTo(routeGroupRef.current);

      onRoute({ meters, seconds: walkMinutes * 60 });
    };

    if (
      cachedRoute &&
      cachedRoute.shelterId === selectedShelter.id &&
      cachedRoute.originKey === originKey &&
      cachedRoute.path.length >= 2
    ) {
      drawRoute(cachedRoute.path, cachedRoute.distanceKm, cachedRoute.walkMinutes, cachedRoute.meters);
    } else {
      fetchOsrmWalkRoute(userPos, dest).then(r => {
        if (cancelled) return;
        drawRoute(r.path, r.distanceKm, r.walkMinutes, r.meters);
        onRouteResolved?.({
          shelterId: selectedShelter.id,
          originKey,
          meters: r.meters,
          distanceKm: r.distanceKm,
          walkMinutes: r.walkMinutes,
          driveMinutes: r.driveMinutes,
          path: r.path,
          isRoadRoute: r.isRoadRoute
        });
      });
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario.id, scenario.lat, scenario.lon, selectedShelter?.id, userPos.lat, userPos.lng, language]);

  const Lbl = LABELS[language];

  return (
    <>
      <div
        ref={hostRef}
        className="terra-leaflet-map"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      />
      <div className="map-layer-pills-bar" style={{ zIndex: 450 }}>
        {(['roadmap', 'dark', 'terrain', 'hybrid'] as ActiveLayerId[]).map(k => (
          <button
            key={k}
            type="button"
            className={`map-floating-layer-pill ${activeLayer === k ? 'active' : ''}`}
            onClick={() => onMapLayerChange(k)}
          >
            {Lbl[k]}
          </button>
        ))}
      </div>
    </>
  );
};
