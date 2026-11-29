interface ApiRequest {
  url?: string;
  method?: string;
  headers?: Record<string, string>;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (data: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

/**
 * Runtime Google Maps client configuration endpoint for Vercel.
 * Ensures the client-side Google Maps SDK receives the configured API key
 * whether it was named VITE_GOOGLE_MAPS_API_KEY, GOOGLE_MAPS_API_KEY,
 * or NEXT_PUBLIC_GOOGLE_MAPS_API_KEY in Vercel Environment Variables.
 */
export default function handler(_req: ApiRequest, res: ApiResponse) {
  const apiKey = (
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_KEY ||
    ''
  ).trim();

  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(200).json({
    googleMapsApiKey: apiKey,
    configured: Boolean(apiKey)
  });
}
