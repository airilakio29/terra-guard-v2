import type { ScenarioData, ShelterInfo } from '../types';

const LAT_PER_UNIT = 0.00018; // ~20 m per grid unit
const LNG_PER_UNIT = 0.0002;
const METERS_PER_UNIT = 22;

/** Realistic human walking pace (~4.8 km/h = 80 m/min) */
export const WALKING_SPEED_KMH = 4.8;
/** Urban driving speed (~30 km/h) */
export const DRIVING_SPEED_KMH = 30;

export function computeWalkingMinutes(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return 1;
  return Math.max(1, Math.round((distanceKm / WALKING_SPEED_KMH) * 60));
}

export function computeDrivingMinutes(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return 1;
  return Math.max(1, Math.round((distanceKm / DRIVING_SPEED_KMH) * 60));
}

export interface ResolvedShelterRoute {
  shelterId: string;
  originKey: string;
  meters: number;
  distanceKm: number;
  walkMinutes: number;
  driveMinutes: number;
  path: { lat: number; lng: number }[];
  isRoadRoute: boolean;
}

export const toLatLng = (
  s: ScenarioData,
  x: number,
  y: number,
  realLat?: number,
  realLon?: number
) => {
  if (typeof realLat === 'number' && typeof realLon === 'number') {
    return { lat: realLat, lng: realLon };
  }
  return {
    lat: s.lat + (50 - y) * LAT_PER_UNIT,
    lng: s.lon + (x - 50) * LNG_PER_UNIT
  };
};

export const unitsToMeters = (units: number) => units * METERS_PER_UNIT;

/**
 * Single shared selector for shelter distance and walking/driving ETAs.
 * Uses cached routed road distance when available, and ALWAYS computes walking ETA
 * from actual distance at a realistic 4.8 km/h walking speed so driving duration
 * is never mislabeled as walking time.
 */
export function getShelterMetrics(
  shelter: ShelterInfo,
  resolvedRoute?: ResolvedShelterRoute | null
) {
  const hasMatchingRoute =
    Boolean(resolvedRoute) && resolvedRoute!.shelterId === shelter.id && resolvedRoute!.distanceKm > 0;

  const distanceKm = hasMatchingRoute
    ? Math.round(resolvedRoute!.distanceKm * 100) / 100
    : shelter.distanceKm;

  const walkMinutes = computeWalkingMinutes(distanceKm);
  const driveMinutes = hasMatchingRoute
    ? resolvedRoute!.driveMinutes
    : computeDrivingMinutes(distanceKm);

  return {
    distanceKm,
    walkMinutes,
    driveMinutes,
    isRoadRoute: hasMatchingRoute && Boolean(resolvedRoute!.isRoadRoute),
    availableSpots: Math.max(0, shelter.capacityTotal - shelter.capacityCurrent)
  };
}
