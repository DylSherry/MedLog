import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  test: { include: ['tests/**/*.test.ts'] },
  base: './', // works at any address, including github.io/MedLog
  define: { __VERSION__: JSON.stringify(pkg.version) },
  plugins: [react(), {
    // Says which version is online. It's left out of the offline files, so it's always fetched fresh.
    name: 'version-file', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: pkg.version }) }); },
  }, VitePWA({
    registerType: 'prompt',
    includeAssets: ['apple-touch-icon.png', 'icon-192.png'],
    workbox: { globPatterns: ['**/*.{js,css,html,woff2,png}'], cleanupOutdatedCaches: true, importScripts: ['push.js'] },
    manifest: {
      name: 'MedLog', short_name: 'MedLog', description: 'A private log for medication, wellbeing and water.', lang: 'en',
      display: 'standalone', orientation: 'portrait', start_url: './', scope: './', background_color: '#f8f5fc', theme_color: '#f8f5fc',
      icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    },
  })],
});
