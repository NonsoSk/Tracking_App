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
          id: '/',
          name: 'Keke Ledger',
          short_name: 'Keke Ledger',
          description:
            'Weekly remittances, receipts, repairs and payback for keke owners and the managers who remit to them.',
          lang: 'en-NG',
          dir: 'ltr',
          theme_color: '#142039',
          background_color: '#142039',
          display: 'standalone',
          orientation: 'portrait',
          scope: '/',
          start_url: '/',
          categories: ['finance', 'business', 'productivity'],
          screenshots: [
            { src: 'screenshots/1-manager-pay.png', sizes: '1170x2340', type: 'image/png', form_factor: 'narrow', label: 'One tap to record the weekly money' },
            { src: 'screenshots/2-whatsapp.png', sizes: '1170x2340', type: 'image/png', form_factor: 'narrow', label: 'Receipt and message go to WhatsApp together' },
            { src: 'screenshots/3-owner-home.png', sizes: '1170x2340', type: 'image/png', form_factor: 'narrow', label: 'Confirm payments with the receipt in view' },
            { src: 'screenshots/4-profit.png', sizes: '1170x2340', type: 'image/png', form_factor: 'narrow', label: 'See when the keke pays for itself' },
            { src: 'screenshots/5-past-weeks.png', sizes: '1170x2340', type: 'image/png', form_factor: 'narrow', label: 'Fill in past weeks in one go' },
          ],
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          // Store screenshots and the legal pages don't need to be stored on every phone.
          globIgnores: ['screenshots/**', 'privacy.html', 'terms.html'],
          navigateFallbackDenylist: [/^\/\.well-known\//, /^\/privacy\.html/, /^\/terms\.html/],
        },
      }),
    ],
    build: preview
      ? { outDir: 'dist-preview', assetsInlineLimit: 100_000_000, cssCodeSplit: false, copyPublicDir: false }
      : { outDir: 'dist' },
    test: { include: ['src/**/*.test.ts'] },
  };
});
