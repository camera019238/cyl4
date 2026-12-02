import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig, type Plugin} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));

const MIME_BY_EXT: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function readDistBundleManifest(distDir: string) {
  const indexHtmlPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) return null;
  const html = fs.readFileSync(indexHtmlPath, 'utf8');
  const scriptMatch = html.match(
    /<script[^>]*type="module"[^>]*src="([^"]+)"/i,
  );
  const cssMatch = html.match(
    /<link[^>]*rel="stylesheet"[^>]*href="([^"]*assets\/[^"]+\.css)"/i,
  );
  const entryJs = scriptMatch?.[1]?.replace(/^\.\//, '').replace(/^\//, '') ?? '';
  const entryCss = cssMatch?.[1]?.replace(/^\.\//, '').replace(/^\//, '') ?? '';
  const assetsDir = path.join(distDir, 'assets');
  const chunks: string[] = [];
  if (fs.existsSync(assetsDir)) {
    for (const file of fs.readdirSync(assetsDir)) {
      if (
        file.endsWith('.js') &&
        `assets/${file}` !== entryJs &&
        !file.startsWith('index-')
      ) {
        chunks.push(file);
      }
    }
  }
  return {entryJs, entryCss, chunks};
}

function bundleExportBridge(): Plugin {
  const distDir = path.resolve(ROOT_DIR, 'dist');
  return {
    name: 'bundle-export-bridge',
    writeBundle() {
      const manifest = readDistBundleManifest(distDir);
      if (manifest) {
        fs.writeFileSync(
          path.join(distDir, 'bundle-manifest.json'),
          JSON.stringify(manifest, null, 2),
          'utf8',
        );
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const reqPath = (req.url ?? '').split('?')[0];
        if (reqPath === '/__bundle_export__/manifest.json') {
          const manifest = readDistBundleManifest(distDir);
          if (!manifest || !manifest.entryJs || !manifest.entryCss) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({error: 'dist not built'}));
            return;
          }
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(manifest));
          return;
        }
        if (reqPath.startsWith('/__bundle_export__/file/')) {
          const rel = reqPath
            .slice('/__bundle_export__/file/'.length)
            .replace(/^\/+/, '');
          const resolved = path.resolve(distDir, rel);
          if (
            !resolved.startsWith(distDir + path.sep) ||
            !fs.existsSync(resolved) ||
            fs.statSync(resolved).isDirectory()
          ) {
            res.statusCode = 404;
            res.end('Not found');
            return;
          }
          const ext = path.extname(resolved).toLowerCase();
          res.statusCode = 200;
          res.setHeader(
            'Content-Type',
            MIME_BY_EXT[ext] ?? 'application/octet-stream',
          );
          res.end(fs.readFileSync(resolved));
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig(() => {
  return {
    base: '/',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeManifestIcons: false,
        includeAssets: [
          'assets/aistudio/cabecera.mp4',
        ],
        manifest: {
          id: '/',
          name: 'Cifras y Letras: Plató v4',
          short_name: 'Plató v4',
          description:
            'Concurso de Cifras y Letras con diccionario español, solucionador paso a paso, duelo CPU y modo offline.',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait-primary',
          background_color: '#070D19',
          theme_color: '#070D19',
          lang: 'es',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: 'icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,mp3}'],
          globIgnores: [
            '_headers',
            '_redirects',
            'bundle-manifest.json',
            'assets/aistudio/*.js',
            'assets/aistudio/*.css',
            'assets/aistudio/*.html',
            'assets/aistudio/*.webmanifest',
            'assets/aistudio/*.png',
            'assets/aistudio/*.svg',
            'assets/aistudio/*.txt',
          ],
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/assets\//, /\.[a-zA-Z0-9]+$/],
          runtimeCaching: [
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
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
      bundleExportBridge(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(ROOT_DIR, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
