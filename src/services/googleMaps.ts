// Google Maps loader + Walking Route helper (DirectionsService + Routes API v2 + geometric fallback)

const envMeta = import.meta.env as Record<string, string | undefined>;

let resolvedKey: string = (
  envMeta.VITE_GOOGLE_MAPS_API_KEY ||
  envMeta.GOOGLE_MAPS_API_KEY ||
  envMeta.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
  envMeta.VITE_GOOGLE_MAPS_KEY ||
  ''
).trim();

let runtimeCheckPromise: Promise<string> | null = null;

/** Synchronous check whether a build-time or already-resolved Google Maps key is present. */
export const hasGoogleKey = (): boolean => Boolean(resolvedKey);

/** Returns the active Google Maps API key, checking /api/maps-config on Vercel if not baked into build. */
export async function resolveGoogleMapsKey(): Promise<string> {
  if (resolvedKey) return resolvedKey;
  if (runtimeCheckPromise) return runtimeCheckPromise;

  runtimeCheckPromise = (async () => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const res = await fetch('/api/maps-config', { signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = (await res.json()) as { googleMapsApiKey?: string };
          if (data?.googleMapsApiKey && typeof data.googleMapsApiKey === 'string') {
            resolvedKey = data.googleMapsApiKey.trim();
          }
        }
      }
    } catch {
      // Ignore runtime fetch errors in pure static / offline environments
    }
    return resolvedKey;
  })();

  return runtimeCheckPromise;
}

let loadPromise: Promise<void> | null = null;

/**
 * Loads the Google Maps JavaScript API once with places, geometry, and marker libraries.
 * Prevents duplicate script injection across tab switches.
 */
export async function loadGoogleMaps(): Promise<void> {
  const key = await resolveGoogleMapsKey();
  if (!key) {
    throw new Error('missing-key');
  }

  if (typeof google !== 'undefined' && typeof google.maps?.importLibrary === 'function') {
    return;
  }

  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = new Promise<void>((resolve, reject) => {
    const w = window as unknown as {
      gm_authFailure?: () => void;
      __gmapsReady?: () => void;
    };

    w.gm_authFailure = () => {
      console.error('[GoogleMaps] Authentication failure (gm_authFailure). Check API key restrictions or billing on Google Cloud Console.');
      loadPromise = null;
      reject(new Error('auth-failure'));
    };

    w.__gmapsReady = () => {
      resolve();
    };

    const existingScript = document.getElementById('terra-google-maps-sdk') as HTMLScriptElement | null;
    if (existingScript) {
      if (typeof google !== 'undefined' && typeof google.maps?.importLibrary === 'function') {
        resolve();
        return;
      }
      existingScript.addEventListener('load', () => resolve(), { once: true });
      existingScript.addEventListener('error', () => {
        loadPromise = null;
        reject(new Error('network'));
      }, { once: true });
      return;
    }

    const s = document.createElement('script');
    s.id = 'terra-google-maps-sdk';
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&libraries=places,geometry,marker&loading=async&callback=__gmapsReady`;
    s.async = true;
    s.defer = true;
    s.onerror = () => {
      console.error('[GoogleMaps] Network error loading Google Maps JavaScript SDK.');
      loadPromise = null;
      s.remove();
      reject(new Error('network'));
    };
    document.head.appendChild(s);
  });

  return loadPromise;
}

export interface WalkRoute {
  meters: number;
  seconds: number;
  path?: { lat: number; lng: number }[];
  encodedPolyline?: string;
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
 * Fetches a walking route between user location and shelter.
 * 1. Tries built-in Maps JS DirectionsService (works with standard Maps JS API key).
 * 2. Falls back to Google Routes API v2 REST endpoint.
 * 3. Falls back to geometric path if Directions/Routes APIs are not enabled on the key.
 */
export async function fetchWalkRoute(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
): Promise<WalkRoute> {
  // 1. Try Maps JS DirectionsService
  if (typeof google !== 'undefined' && google.maps?.DirectionsService) {
    try {
      const ds = new google.maps.DirectionsService();
      const result = await ds.route({
        origin: from,
        destination: to,
        travelMode: google.maps.TravelMode.WALKING
      });
      const route = result.routes?.[0];
      const leg = route?.legs?.[0];
      if (route && leg) {
        const path = route.overview_path?.map(p => ({ lat: p.lat(), lng: p.lng() })) || [from, to];
        return {
          meters: leg.distance?.value ?? Math.round(haversineMeters(from, to) * 1.25),
          seconds: leg.duration?.value ?? Math.round((haversineMeters(from, to) * 1.25) / 1.3),
          path,
          encodedPolyline: route.overview_polyline
        };
      }
    } catch {
      // Continue to Routes API v2 or geometric fallback
    }
  }

  // 2. Try Routes API v2 REST endpoint if key is present
  const key = await resolveGoogleMapsKey();
  if (key) {
    try {
      const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': key,
          'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline'
        },
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: from.lat, longitude: from.lng } } },
          destination: { location: { latLng: { latitude: to.lat, longitude: to.lng } } },
          travelMode: 'WALK'
        })
      });
      if (res.ok) {
        const data = await res.json();
        const r = data.routes?.[0];
        if (r) {
          return {
            meters: r.distanceMeters,
            seconds: parseInt(String(r.duration), 10),
            encodedPolyline: r.polyline?.encodedPolyline
          };
        }
      }
    } catch {
      // Continue to geometric fallback
    }
  }

  // 3. Geometric walking path fallback so the route polyline always renders on the map
  const directMeters = haversineMeters(from, to);
  const walkMeters = Math.max(50, Math.round(directMeters * 1.22));
  const walkSeconds = Math.max(60, Math.round(walkMeters / 1.35));
  const midLat = (from.lat + to.lat) / 2 + (to.lng - from.lng) * 0.12;
  const midLng = (from.lng + to.lng) / 2 - (to.lat - from.lat) * 0.12;

  return {
    meters: walkMeters,
    seconds: walkSeconds,
    path: [from, { lat: midLat, lng: midLng }, to]
  };
}
