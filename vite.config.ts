import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'
import { VitePWA } from 'vite-plugin-pwa'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // Determine which HTML entry to use per target
  const modeToHtml: Record<string, string> = {
    passenger: 'passenger.html',
    driver: 'driver.html',
    admin: 'admin.html',
  };

  const htmlFile = modeToHtml[mode] || 'index.html';
  const entryName = modeToHtml[mode] ? mode : 'main';

  return {
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'auto',
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: /.*\/script\.google\.com\/.*/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'gas-api-cache',
                networkTimeoutSeconds: 5,
                expiration: {
                  maxEntries: 50,
                  maxAgeSeconds: 60 * 60 * 24,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: /\.(?:js|css|html|png|svg|ico|woff2)$/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'static-assets',
                expiration: {
                  maxEntries: 100,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            }
          ]
        },
        manifest: {
          name: 'TaxiWork Dispatch',
          short_name: 'TaxiWork',
          description: 'מערכת ניהול ושיגור מוניות מתקדמת',
          theme_color: '#0F172A',
          background_color: '#0F172A',
          display: 'standalone',
          icons: [
            {
              src: 'icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any maskable'
            },
            {
              src: 'icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable'
            }
          ]
        }
      }),
      {
        name: 'rename-html',
        enforce: 'post',
        generateBundle(_, bundle) {
          const htmlFileName = modeToHtml[mode] || 'index.html';
          if (bundle[htmlFileName]) {
            bundle['index.html'] = { ...bundle[htmlFileName], fileName: 'index.html' };
            delete bundle[htmlFileName];
          }
        },
      }
    ],
    base: '/',
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-leaflet', 'leaflet', 'react-is']
    },
    build: {
      outDir: mode === 'production' ? 'dist' : `dist/${mode}`,
      emptyOutDir: true,
      sourcemap: false,
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        input: resolve(__dirname, htmlFile),
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-router-dom'],
            'vendor-ui': ['lucide-react', 'recharts'],
          },
        },
      },
    },
  };
});
