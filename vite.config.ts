import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { processChatRequest } from './api/chat.ts';

function terraGuardDevChatApi(env: Record<string, string>): Plugin {
  return {
    name: 'terra-guard-dev-chat-api',
    configureServer(server) {
      server.middlewares.use('/api/chat', (req, res, next) => {
        if (!req.url || (req.url !== '/' && !req.url.startsWith('/?'))) {
          next();
          return;
        }

        res.setHeader('Content-Type', 'application/json; charset=utf-8');

        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }

        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ reason: 'method_not_allowed', error: 'Method not allowed. Use POST /api/chat.' }));
          return;
        }

        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          const rawBody = Buffer.concat(chunks).toString('utf-8');
          void processChatRequest(rawBody, {
            GEMINI_API_KEY: env.GEMINI_API_KEY || process.env.GEMINI_API_KEY,
            VITE_GEMINI_API_KEY: env.VITE_GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY,
            GOOGLE_GEMINI_API_KEY: env.GOOGLE_GEMINI_API_KEY || process.env.GOOGLE_GEMINI_API_KEY,
            GROQ_API_KEY: env.GROQ_API_KEY || process.env.GROQ_API_KEY,
            VITE_GROQ_API_KEY: env.VITE_GROQ_API_KEY || process.env.VITE_GROQ_API_KEY
          })
            .then(result => {
              res.statusCode = result.status;
              res.end(JSON.stringify(result.payload));
            })
            .catch(err => {
              res.statusCode = 500;
              res.end(
                JSON.stringify({
                  reason: 'dev_middleware_error',
                  error: err instanceof Error ? err.message : String(err)
                })
              );
            });
        });
      });
    }
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const resolvedGoogleMapsKey = (
    env.VITE_GOOGLE_MAPS_API_KEY ||
    env.GOOGLE_MAPS_API_KEY ||
    env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    env.VITE_GOOGLE_MAPS_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();

  return {
    envPrefix: ['VITE_', 'NEXT_PUBLIC_', 'GOOGLE_MAPS_'],
    define: resolvedGoogleMapsKey
      ? {
          'import.meta.env.VITE_GOOGLE_MAPS_API_KEY': JSON.stringify(resolvedGoogleMapsKey),
        }
      : undefined,
    plugins: [
      react(),
      terraGuardDevChatApi(env),
      VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: [
        'favicon.ico',
        'favicon.svg',
        'favicon.png',
        'favicon-16x16.png',
        'favicon-32x32.png',
        'apple-touch-icon.png',
        'logo.png',
        'icons.svg',
        'offline.html',
        'splash/*.png',
      ],
      manifest: {
        name: 'Terra Guard V2',
        short_name: 'Terra Guard',
        description: 'Citizen Disaster Companion — Mobile-first flood and disaster safety guidance for everyday Malaysians.',
        id: '/',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        lang: 'en',
        categories: ['utilities', 'weather', 'navigation'],
        theme_color: '#F8FAFC',
        background_color: '#F8FAFC',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/apple-touch-icon.png',
            sizes: '180x180',
            type: 'image/png',
            purpose: 'any',
          },
        ],
        shortcuts: [
          {
            name: 'Emergency SOS & Kit',
            short_name: 'SOS & Kit',
            description: 'Instant emergency hotline access and 72-hour survival checklist',
            url: '/?tab=sos',
            icons: [
              {
                src: '/pwa-192x192.png',
                sizes: '192x192',
              },
            ],
          },
          {
            name: 'Live Hazard Map',
            short_name: 'Live Map',
            description: 'Live hazard zones, flood levels, and nearest evacuation shelters',
            url: '/?tab=map',
            icons: [
              {
                src: '/pwa-192x192.png',
                sizes: '192x192',
              },
            ],
          },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/__/, /^\/api/],
        runtimeCaching: [
          // 1. Live IPU & DOE APIMS reading: Stale-While-Revalidate with caching
          {
            urlPattern: /^https:\/\/eqms\.doe\.gov\.my\/api3\/.*|^\/api\/apims.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'doe-apims-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 24 * 60 * 60, // 24 hours
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          // 2. OpenWeather API: StaleWhileRevalidate fallback
          {
            urlPattern: /^https:\/\/api\.openweathermap\.org\/data\/2\.5\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'weather-cache',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 6 * 60 * 60, // 6 hours
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          // 3. Map tiles (Esri ArcGIS public basemaps): CacheFirst capped at ~250 entries & 7 days
          {
            urlPattern: /https:\/\/server\.arcgisonline\.com\/ArcGIS\/rest\/services\/.*\/tile\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'map-tiles-esri-v2',
              expiration: {
                maxEntries: 250,
                maxAgeSeconds: 7 * 24 * 60 * 60, // 7 days
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          // 4. Google Fonts stylesheets & webfonts
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'google-fonts-stylesheets',
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              expiration: {
                maxEntries: 30,
                maxAgeSeconds: 365 * 24 * 60 * 60,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          // 5. Explicitly NEVER cache Firebase Auth, Firestore writes, Google Maps JS/Routes, or AI calls
          {
            urlPattern: /^\/api\/chat.*|^https:\/\/api\.groq\.com\/.*|^https:\/\/identitytoolkit\.googleapis\.com\/.*|^https:\/\/securetoken\.googleapis\.com\/.*|^https:\/\/firestore\.googleapis\.com\/.*|^https:\/\/generativelanguage\.googleapis\.com\/.*|^https:\/\/maps\.googleapis\.com\/.*|^https:\/\/routes\.googleapis\.com\/.*/i,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  server: {
    proxy: {
      '/api/apims': {
        target: 'https://eqms.doe.gov.my',
        changeOrigin: true,
        rewrite: () =>
          '/api3/publicmapproxy/PUBLIC_DISPLAY/CAQM_MCAQM_Current_Reading/MapServer/0/query?where=1%3D1&outFields=*&returnGeometry=false&f=json',
        headers: {
          Referer: 'https://eqms.doe.gov.my/APIMS/main',
        },
      },
    },
  },
  };
});
