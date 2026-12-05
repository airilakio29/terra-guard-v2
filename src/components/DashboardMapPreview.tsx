import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Navigation, Compass } from 'lucide-react';
import type { ScenarioData, ShelterInfo } from '../types';
import { toLatLng, type ResolvedShelterRoute } from '../data/geo';
import { fetchOsrmWalkRoute } from './InteractiveMapView';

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

/**
 * Compact, non-interactive live Leaflet + Esri ArcGIS map preview for the Status dashboard.
 * Auto-syncs to Dark Esri tiles in Monsoon Slate, fits bounds around user GPS + nearest shelter,
 * locks all interactions so vertical mobile scrolling never gets trapped, and shows a themed
 * skeleton pulse while tiles load.
 */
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
  const mapRef = useRef<L.Map | null>(null);
  const tilesGroupRef = useRef<L.LayerGroup | null>(null);
  const overlaysGroupRef = useRef<L.LayerGroup | null>(null);
  const [tilesReady, setTilesReady] = useState(false);

  const activeLayer: 'roadmap' | 'dark' | 'terrain' | 'hybrid' =
    mapLayerOverride === 'auto' ? (isDarkTheme ? 'dark' : 'roadmap') : mapLayerOverride;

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

  // 1. Initialize locked, non-interactive Leaflet map once
  useEffect(() => {
    const el = hostRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [userPos.lat, userPos.lng],
      zoom: 14,
      dragging: false,
      scrollWheelZoom: false,
      touchZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
      zoomControl: false,
      attributionControl: false
    });

    tilesGroupRef.current = L.layerGroup().addTo(map);
    overlaysGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      tilesGroupRef.current = null;
      overlaysGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Load theme-matched keyless Esri ArcGIS tiles
  useEffect(() => {
    const group = tilesGroupRef.current;
    if (!group) return;
    group.clearLayers();
    setTilesReady(false);

    let primaryLayer: L.TileLayer;

    if (activeLayer === 'dark') {
      primaryLayer = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 18, maxNativeZoom: 16 }
      ).addTo(group);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 18, maxNativeZoom: 16 }
      ).addTo(group);
    } else if (activeLayer === 'terrain') {
      primaryLayer = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 18 }
      ).addTo(group);
    } else if (activeLayer === 'hybrid') {
      primaryLayer = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 18 }
      ).addTo(group);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 18, opacity: 0.9 }
      ).addTo(group);
    } else {
      primaryLayer = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 18 }
      ).addTo(group);
    }

    const markReady = () => setTilesReady(true);
    primaryLayer.once('load', markReady);
    // Safety fallback timer so preview always reveals cleanly even on slow tiles
    const timer = window.setTimeout(markReady, 1400);

    return () => {
      window.clearTimeout(timer);
      primaryLayer.off('load', markReady);
    };
  }, [activeLayer]);

  // 3. Plot user beacon, shelter H marker, walking route polyline, and auto-fit bounds
  useEffect(() => {
    const map = mapRef.current;
    const group = overlaysGroupRef.current;
    if (!map || !group) return;

    let cancelled = false;
    group.clearLayers();

    const userIcon = L.divIcon({
      className: 'terra-leaflet-icon-host',
      html: `
        <div class="terra-user-pin">
          <div class="terra-user-pin__dot-wrap">
            <span class="terra-user-pin__pulse"></span>
            <span class="terra-user-pin__dot"></span>
          </div>
        </div>
      `,
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });

    const shelterIcon = L.divIcon({
      className: 'terra-leaflet-icon-host',
      html: `
        <div class="terra-shelter-pin terra-shelter-pin--compact">
          <span class="terra-shelter-pin__badge">H</span>
        </div>
      `,
      iconSize: [0, 0],
      iconAnchor: [0, 14]
    });

    L.marker([userPos.lat, userPos.lng], { icon: userIcon, interactive: false, zIndexOffset: 200 }).addTo(group);
    L.marker([shelterPos.lat, shelterPos.lng], { icon: shelterIcon, interactive: false, zIndexOffset: 300 }).addTo(group);

    const fitPoints = (pts: [number, number][]) => {
      if (cancelled || !mapRef.current) return;
      const bounds = L.latLngBounds(pts);
      mapRef.current.fitBounds(bounds, {
        paddingTopLeft: [34, 24],
        paddingBottomRight: [34, 44],
        maxZoom: 16,
        animate: false
      });
    };

    fitPoints([
      [userPos.lat, userPos.lng],
      [shelterPos.lat, shelterPos.lng]
    ]);

    const routeColor = getCssVar('--map-route') || getCssVar('--safe-accent');
    const originKey = `${userPos.lat.toFixed(4)},${userPos.lng.toFixed(4)}`;

    const drawPath = (path: { lat: number; lng: number }[]) => {
      if (cancelled || !overlaysGroupRef.current) return;
      const latLngs: [number, number][] = path.map(p => [p.lat, p.lng]);
      L.polyline(latLngs, {
        color: routeColor,
        weight: 4.5,
        opacity: 0.92,
        dashArray: '7 5',
        lineCap: 'round',
        interactive: false
      }).addTo(overlaysGroupRef.current);
      fitPoints([[userPos.lat, userPos.lng], [shelterPos.lat, shelterPos.lng], ...latLngs]);
    };

    if (
      cachedRoute &&
      cachedRoute.shelterId === nearestShelter.id &&
      cachedRoute.originKey === originKey &&
      cachedRoute.path.length >= 2
    ) {
      drawPath(cachedRoute.path);
    } else {
      fetchOsrmWalkRoute(userPos, shelterPos).then(r => {
        if (cancelled) return;
        drawPath(r.path);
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
      });
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    scenario.id,
    scenario.lat,
    scenario.lon,
    nearestShelter.id,
    userPos.lat,
    userPos.lng
  ]);

  return (
    <div className="radar-viewport radar-viewport--live">
      {/* Real non-interactive live map canvas (pointer-events: none prevents scroll trapping) */}
      <div
        ref={hostRef}
        className="radar-map-canvas terra-leaflet-map"
        aria-hidden="true"
      />

      {/* Graceful themed skeleton pulse while tiles load (NO fake SVG grid) */}
      {!tilesReady && (
        <div className="radar-map-skeleton" aria-hidden="true">
          <div className="radar-map-skeleton__pulse" />
          <div className="radar-map-skeleton__label">
            <Compass size={14} className="spin-icon" />
            <span>{bm ? 'Memuatkan peta langsung…' : 'Loading live map preview…'}</span>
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
