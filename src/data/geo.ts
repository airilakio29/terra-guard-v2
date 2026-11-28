import type { ScenarioData, ShelterInfo } from '../types';

const LAT_PER_UNIT = 0.00018; // ~20 m per grid unit
const LNG_PER_UNIT = 0.0002;
const METERS_PER_UNIT = 22;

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
 * Guarantees that Dewan Serbaguna Komuniti Ipoh (and all other shelters)
 * display the exact same distance and ETA across Status tab, Radar preview,
 * and Live Map bottom sheet.
 */
export function getShelterMetrics(shelter: ShelterInfo) {
  return {
    distanceKm: shelter.distanceKm,
    walkMinutes: shelter.walkMinutes,
    driveMinutes: shelter.driveMinutes,
    availableSpots: Math.max(0, shelter.capacityTotal - shelter.capacityCurrent)
  };
}
