# Despliegue en Cloudflare (Pages desde GitHub y Workers)

Esta aplicación está lista para exportarse desde AI Studio a **GitHub** y desplegarse directamente en **Cloudflare Pages** con sus funciones `/api/*` incluidas.

## Opción 1: Cloudflare Pages desde GitHub (Recomendada)
1. Sube el proyecto exportado a tu repositorio de GitHub.
2. En **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**, selecciona tu repositorio.
3. Configura el build:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. En **Settings → Environment variables**, añade tu clave secreta:
   - `GEMINI_API_KEY` = tu clave de Gemini API
5. Despliega: Cloudflare Pages servirá la aplicación desde `dist/` y activará automáticamente las rutas `/functions/api/*` (`/api/verify-word`, `/api/solve-rack`, `/api/health`, `/api/daily-challenge`).

## Opción 2: Cloudflare Pages por CLI (`wrangler.toml`)
```bash
npm install
npm run cf:pages
```

## Opción 3: Cloudflare Workers (`wrangler.worker.toml`)
```bash
npm install
npm run cf:deploy
```

## Opción 4: Subida directa sin CLI (Upload assets)
Desde **Ajustes → App de Cloudflare** puedes descargar `cifras-y-letras-cloudflare.zip` para subirlo en *Pages → Upload assets*.
