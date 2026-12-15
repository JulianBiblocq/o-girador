import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { percussionWorkletPlugin } from './vite-plugins/percussionWorkletPlugin.ts';
import { serveMixdownPlugin } from './vite-plugins/serveMixdownPlugin.ts';
import { signalsmithWasmPlugin } from './vite-plugins/signalsmithWasmPlugin.ts';

// Stratégie de mise en cache à la volée (Runtime Caching) pour la PWA
const pwaRuntimeCaching = [
  {
    urlPattern: /\.(?:mp3|ogg|wav|m4a)$/i,
    handler: 'CacheFirst' as const,
    options: {
      cacheName: 'audio-samples-cache',
      expiration: {
        maxEntries: 500,
        maxAgeSeconds: 30 * 24 * 60 * 60,
      },
      cacheableResponse: { statuses: [200] },
      plugins: [
        {
          cacheWillUpdate: async ({ response }: { response: Response }) => {
            if (!response || response.status !== 200) return null;
            const ct = (response.headers.get('content-type') || '').toLowerCase();
            if (ct.includes('text/html')) return null;
            return response;
          },
        },
      ],
    },
  },
  {
    urlPattern: /^https:\/\/firebasestorage\.googleapis\.com/,
    handler: 'CacheFirst' as const,
    options: {
      cacheName: 'firebase-storage-cache',
      expiration: {
        maxEntries: 50,
        maxAgeSeconds: 30 * 24 * 60 * 60,
      },
      cacheableResponse: { statuses: [0, 200] },
    },
  },
];

export default defineConfig(({ command }) => {
  return {
    base: '/',
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) return 'firebase';
            if (id.includes('node_modules/tone')) return 'tone';
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) return 'react';
            if (id.includes('node_modules/@dnd-kit')) return 'dnd-kit';
          },
        },
      },
    },
    esbuild: {
      drop: command === 'build' ? ['console', 'debugger'] : [],
    },
    worker: {
      plugins: () => [signalsmithWasmPlugin()],
    },
    plugins: [
      percussionWorkletPlugin(),
      signalsmithWasmPlugin(),
      react(),
      tailwindcss(),
      VitePWA({
        injectRegister: false,
        manifest: {
          name: 'O Girador — Sequenciador de Percussões Brasileiras',
          short_name: 'Sequenciador',
          description: 'Sequenciador circular e estúdio de treino para percussões brasileiras e coletivos rítmicos (Maracatu, Batucada, Samba, Samba-Reggae, Capoeira). Crie, visualize e escute padrões rítmicos.',
          theme_color: '#8B2A1A',
          background_color: '#F4ECD8',
          display: 'standalone',
          orientation: 'any',
          launch_handler: { client_mode: 'focus-existing' },
          icons: [
            { src: '/icon-192-v2.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icon-512-v2.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/icon-192-maskable-v2.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
            { src: '/icon-512-maskable-v2.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,webp,svg,webmanifest,json,woff2,otf}'],
          globIgnores: ['**/version.json', '**/guide/**'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          runtimeCaching: pwaRuntimeCaching,
          navigateFallbackDenylist: [/^\/tutorial\.html$/],
        },
      }),
      serveMixdownPlugin(import.meta.dirname),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      port: 5174,
      strictPort: true,
      host: '0.0.0.0',
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    test: {
      include: ['src/**/*.{test,spec}.{ts,tsx}'],
      passWithNoTests: true,
    },
  } as any;
});
