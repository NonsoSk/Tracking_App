import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` makes the installable app in dist/.
// `npm run build:preview` makes one self-contained HTML file (dist-preview/)
// that always runs on-device with sample data, for sharing a look at the app.
export default defineConfig(({ mode }) => {
  const preview = mode === 'preview';
  return {
    plugins: [
      react(),
      preview && viteSingleFile({ removeViteModuleLoader: true }),
      VitePWA({
        // Off in the preview build, which runs inside pages where service workers aren't allowed.
        disable: preview,
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'Keke Ledger',
          short_name: 'Keke Ledger',
          description: 'Track weekly keke remittances, expenses and payback.',
          theme_color: '#142039',
          background_color: '#142039',
          display: 'standalone',
          start_url: '/',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
      }),
    ],
    build: preview
      ? { outDir: 'dist-preview', assetsInlineLimit: 100_000_000, cssCodeSplit: false, copyPublicDir: false }
      : { outDir: 'dist' },
    test: { include: ['src/**/*.test.ts'] },
  };
});
