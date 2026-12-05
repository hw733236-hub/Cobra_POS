import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import { VitePWA, type ManifestOptions } from 'vite-plugin-pwa';

const certDir = fileURLToPath(new URL('./certs', import.meta.url));

function readHttpsConfig() {
  const keyPath = fileURLToPath(new URL('./certs/cobra-dev.key', import.meta.url));
  const certPath = fileURLToPath(new URL('./certs/cobra-dev.crt', import.meta.url));
  if (!existsSync(keyPath) || !existsSync(certPath)) {
    throw new Error(
      `Missing HTTPS certificate in ${certDir}. Run scripts/generate-local-cert.ps1 first.`,
    );
  }
  return {
    key: readFileSync(keyPath),
    cert: readFileSync(certPath),
  };
}

/** iOS needs the Apple certificate/profile content types to offer installation. */
function localCertificateContentType(): Plugin {
  return {
    name: 'cobra-local-certificate-content-type',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        if (path === '/cobra-local-ca.mobileconfig') {
          res.setHeader('Content-Type', 'application/x-apple-aspen-config');
        } else if (path === '/cobra-local-ca.crt') {
          res.setHeader('Content-Type', 'application/x-x509-ca-cert');
        }
        next();
      });
    },
  };
}

// Single source of truth for the web app manifest. `vite-plugin-pwa` only emits
// it on build, so dev serves the same JSON through `devWebManifest()` below —
// otherwise browsers fall back to a letter "add to home screen" icon.
const webManifest: Partial<ManifestOptions> = {
  id: '/',
  name: 'Cobra POS',
  short_name: 'Cobra POS',
  description: 'Point of sale for a single-store retail shop.',
  start_url: '/pos',
  scope: '/',
  display: 'standalone',
  orientation: 'any',
  background_color: '#fbf8ff',
  theme_color: '#fbf8ff',
  icons: [
    {
      src: '/icons/icon-192.png',
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: '/icons/icon-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: '/icons/icon-maskable-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
};

/** Serves the manifest (and its <link>) during `npm run dev`, mirroring the build. */
function devWebManifest(manifest: Partial<ManifestOptions>): Plugin {
  return {
    name: 'cobra-dev-web-manifest',
    apply: 'serve',
    transformIndexHtml() {
      return [
        {
          tag: 'link',
          attrs: { rel: 'manifest', href: '/manifest.webmanifest' },
          injectTo: 'head',
        },
      ];
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        if (path !== '/manifest.webmanifest') {
          next();
          return;
        }
        res.setHeader('Content-Type', 'application/manifest+json');
        res.end(JSON.stringify(manifest));
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const useHttps = mode === 'https';

  return {
    plugins: [
      vue(),
      localCertificateContentType(),
      devWebManifest(webManifest),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icons/icon.svg',
          'icons/icon-192.png',
          'icons/icon-512.png',
          'icons/apple-touch-icon.png',
          'icons/favicon-32.png',
        ],
        manifest: webManifest,
        workbox: {
          globPatterns: ['**/*.{js,css,html,png,svg,ico,woff,woff2,jpg,jpeg,webp}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//],
          runtimeCaching: [
            {
              // 商品图 / 收款码：离线时直接命中缓存
              urlPattern: /\/uploads\//,
              handler: 'CacheFirst',
              options: {
                cacheName: 'cobra-uploads',
                expiration: {
                  maxEntries: 300,
                  maxAgeSeconds: 30 * 24 * 60 * 60,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      host: '0.0.0.0',
      port: useHttps ? 5174 : 5173,
      https: useHttps ? readHttpsConfig() : undefined,
      proxy: {
        '/api': {
          target: 'http://localhost:3000',
          changeOrigin: true,
        },
        '/uploads': {
          target: 'http://localhost:3000',
          changeOrigin: true,
        },
      },
    },
  };
});


