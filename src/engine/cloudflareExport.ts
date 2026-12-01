export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

export interface BuiltBundlePayload {
  jsBytes: Uint8Array;
  cssBytes: Uint8Array;
  chunks: { name: string; data: Uint8Array }[];
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipBlob(entries: ZipEntry[]): Blob {
  const encoder = new TextEncoder();
  const localParts: BlobPart[] = [];
  const centralParts: BlobPart[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 2048, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);
    localParts.push(
      localHeader as BlobPart,
      data as BlobPart,
    );

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 2048, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader as BlobPart);

    offset += localHeader.length + data.length;
  }

  let centralSize = 0;
  for (const c of centralParts) {
    centralSize += (c as Uint8Array).length;
  }

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd], {
    type: 'application/zip',
  });
}

export async function fetchBinary(url: string): Promise<Uint8Array | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    if (
      (res.headers.get('content-type') ?? '').toLowerCase().includes('text/html') &&
      !url.endsWith('.html')
    ) {
      return null;
    }
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

export async function resolveBuiltBundle(): Promise<BuiltBundlePayload | null> {
  // 1. Try Vite dev-mode dist bridge or production bundle-manifest.json
  for (const [manifestUrl, basePrefix] of [
    ['/__bundle_export__/manifest.json', '/__bundle_export__/file/'],
    ['./bundle-manifest.json', './'],
  ]) {
    try {
      const res = await fetch(manifestUrl);
      if (res.ok && (res.headers.get('content-type') ?? '').toLowerCase().includes('json')) {
        const meta = (await res.json()) as {
          entryJs?: string;
          entryCss?: string;
          chunks?: string[];
        };
        if (meta.entryJs && meta.entryCss) {
          const jsBytes = await fetchBinary(`${basePrefix}${meta.entryJs}`);
          const cssBytes = await fetchBinary(`${basePrefix}${meta.entryCss}`);
          if (jsBytes && cssBytes) {
            const chunks: { name: string; data: Uint8Array }[] = [];
            for (const c of meta.chunks ?? []) {
              const data = await fetchBinary(`${basePrefix}assets/${c}`);
              if (data) chunks.push({ name: c, data });
            }
            return { jsBytes, cssBytes, chunks };
          }
        }
      }
    } catch {
      // Try next strategy
    }
  }

  // 2. Legacy /bundle/ or active DOM script/css tags (production build)
  let jsBytes = await fetchBinary('./bundle/app.js');
  let cssBytes = await fetchBinary('./bundle/app.css');
  let chunkNames: string[] = [];

  try {
    const metaRes = await fetch('./bundle/files.json');
    if (
      metaRes.ok &&
      (metaRes.headers.get('content-type') ?? '').toLowerCase().includes('json')
    ) {
      const meta = (await metaRes.json()) as { chunks?: unknown };
      chunkNames = Array.isArray(meta.chunks) ? (meta.chunks as string[]) : [];
    }
  } catch {
    // Ignore missing legacy manifest
  }

  if (!jsBytes) {
    const scriptEl = document.querySelector<HTMLScriptElement>(
      'script[type="module"][src]',
    );
    const scriptSrc = scriptEl?.getAttribute('src');
    if (scriptSrc && !scriptSrc.includes('/src/main.tsx')) {
      jsBytes = await fetchBinary(scriptSrc);
    }
  }
  if (!cssBytes) {
    const cssEl = Array.from(
      document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]'),
    ).find((l) => !l.href.includes('fonts.googleapis.com'));
    const cssHref = cssEl?.getAttribute('href');
    if (cssHref) {
      cssBytes = await fetchBinary(cssHref);
    }
  }

  if (!jsBytes || !cssBytes) {
    return null;
  }

  if (chunkNames.length === 0) {
    const matches = new TextDecoder()
      .decode(jsBytes)
      .match(/workbox-window[^"'`\s]+\.js/g);
    if (matches) chunkNames = Array.from(new Set(matches));
  }

  const chunks: { name: string; data: Uint8Array }[] = [];
  for (const chunk of chunkNames) {
    const chunkBytes =
      (await fetchBinary(`./bundle/${chunk}`)) ??
      (await fetchBinary(`./assets/${chunk}`));
    if (chunkBytes) {
      chunks.push({ name: chunk, data: chunkBytes });
    }
  }

  return { jsBytes, cssBytes, chunks };
}

export async function exportCloudflarePagesZip(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const encoder = new TextEncoder();
  const bundle = await resolveBuiltBundle();
  if (!bundle) {
    return {
      ok: false,
      error:
        'Disponible tras compilar para producción (npm run build). En vista previa de desarrollo descarga sw.js, manifest y el respaldo JSON.',
    };
  }

  const { jsBytes, cssBytes, chunks } = bundle;
  const entries: ZipEntry[] = [];
  const indexHtml = `<!doctype html>
<html lang="es" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>Cifras y Letras TV</title>
    <meta name="description" content="Concurso interactivo de Cifras y Letras con diccionario español completo, solucionador paso a paso, duelo contra la máquina, reto diario y soporte PWA offline." />
    <meta property="og:title" content="Cifras y Letras TV" />
    <meta property="og:description" content="Concurso interactivo de Cifras y Letras con diccionario español completo, solucionador paso a paso, duelo contra la máquina, reto diario y soporte PWA offline." />
    <meta property="og:type" content="website" />
    <meta name="theme-color" content="#070D19" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="CifrasLetras" />
    <link rel="icon" href="/icon.ico" sizes="any" />
    <link rel="icon" type="image/svg+xml" href="/icon.svg" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;700;800&family=Outfit:wght@600;700;800;900&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
    <style>html,body,*,*::before,*::after{user-select:none!important;-webkit-user-select:none!important;-moz-user-select:none!important;-ms-user-select:none!important;-webkit-touch-callout:none!important;}</style>
    <link rel="stylesheet" crossorigin href="/assets/app.css" />
    <script type="module" crossorigin src="/assets/app.js"><\/script>
  </head>
  <body class="bg-[#070D19] text-slate-100 antialiased select-none">
    <div id="root"></div>
  </body>
</html>
`;

  const manifestJson = JSON.stringify(
    {
      id: '/',
      name: 'Cifras y Letras TV',
      short_name: 'CifrasLetras',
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
    null,
    2,
  );

  const swAssets = [
    '/',
    '/index.html',
    '/assets/app.js',
    '/assets/app.css',
    ...chunks.map((c) => `/assets/${c.name}`),
    '/assets/aistudio/Lsound_c7ca658e.mp3',
    '/assets/aistudio/Csound_66055636.mp3',
    '/assets/aistudio/button-gong_26dfc93d.mp3',
    '/assets/aistudio/infinite-loop_8ae8f147.mp3',
    '/manifest.webmanifest',
    '/icon.svg',
    '/pwa-192x192.png',
    '/pwa-512x512.png',
  ];

  const swJs = `const CACHE_NAME = 'cifras-letras-cf-v3';
const ASSETS = ${JSON.stringify(swAssets, null, 2)};
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(ASSETS)).catch(() => {}));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request).catch(() => caches.match('/index.html'))
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then((cached) => cached || fetch(e.request))
  );
});
`;

  const headersTxt = `/
  Cache-Control: no-cache, no-store, must-revalidate

/index.html
  Cache-Control: no-cache, no-store, must-revalidate

/sw.js
  Cache-Control: no-cache, no-store, must-revalidate
  Content-Type: application/javascript; charset=utf-8

/workbox-*.js
  Cache-Control: no-cache, no-store, must-revalidate
  Content-Type: application/javascript; charset=utf-8

/manifest.webmanifest
  Cache-Control: no-cache, no-store, must-revalidate
  Content-Type: application/manifest+json; charset=utf-8

/assets/aistudio/cabecera.mp4
  Content-Type: video/mp4
  Cache-Control: public, max-age=86400

/assets/aistudio/*.mp3
  Content-Type: audio/mpeg
  Cache-Control: public, max-age=86400

/assets/*.js
  Cache-Control: public, max-age=31536000, immutable

/assets/*.css
  Cache-Control: public, max-age=31536000, immutable

/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
`;

  const pagesHealthFn = `export async function onRequestGet(context: { env: { GEMINI_API_KEY?: string } }): Promise<Response> {
  return Response.json(
    {
      ok: true,
      app: 'Cifras y Letras TV',
      runtime: 'cloudflare-pages-functions',
      geminiConfigured: Boolean(context.env.GEMINI_API_KEY?.trim()),
      timestamp: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
`;

  const pagesVerifyWordFn = `type CpuDifficulty = 'aprendiz' | 'concursante' | 'maestro';

interface RackWordMatch {
  word: string;
  length: number;
  detail: string;
  category: 'base';
}

function normalizeSpanishWord(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[ÁÀÄÂ]/g, 'A')
    .replace(/[ÉÈËÊ]/g, 'E')
    .replace(/[ÍÌÏÎ]/g, 'I')
    .replace(/[ÓÒÖÔ]/g, 'O')
    .replace(/[ÚÙÜÛ]/g, 'U');
}

function canFormFromRack(word: string, rack: string[]): boolean {
  const pool = new Map<string, number>();
  for (const ch of rack) {
    const norm = normalizeSpanishWord(ch);
    pool.set(norm, (pool.get(norm) ?? 0) + 1);
  }
  for (const ch of word) {
    const rem = pool.get(ch) ?? 0;
    if (rem <= 0) return false;
    pool.set(ch, rem - 1);
  }
  return true;
}

function sanitizeRackSuggestions(rawList: unknown, rack: string[]): RackWordMatch[] {
  if (!Array.isArray(rawList) || rack.length === 0) return [];
  const seen = new Set<string>();
  const out: RackWordMatch[] = [];
  for (const item of rawList) {
    const rec = item as { word?: unknown; detail?: unknown };
    if (typeof rec?.word !== 'string') continue;
    const norm = normalizeSpanishWord(rec.word).replace(/[^A-ZÑ]/g, '');
    if (norm.length < 2 || norm.length > rack.length || seen.has(norm) || !canFormFromRack(norm, rack)) continue;
    seen.add(norm);
    out.push({
      word: norm,
      length: norm.length,
      detail: typeof rec.detail === 'string' && rec.detail.trim() ? rec.detail.trim() : 'palabra española verificada',
      category: 'base',
    });
  }
  return out.sort((a, b) => b.length - a.length || a.word.localeCompare(b.word, 'es'));
}

function pickCpuFromSuggestions(matches: RackWordMatch[], difficulty?: CpuDifficulty) {
  if (!difficulty) return undefined;
  if (matches.length === 0) return { word: '-', points: 0, detail: 'Sin palabra válida' };
  if (difficulty === 'maestro') {
    const best = matches[0];
    return { word: best.word, points: best.length, detail: best.detail };
  }
  if (difficulty === 'concursante') {
    const targetLen = Math.max(4, matches[0].length - (Math.random() < 0.6 ? 1 : 2));
    const pool = matches.filter((m) => m.length >= targetLen - 1 && m.length <= targetLen + 1);
    const pick = pool.length > 0 ? pool[Math.floor(Math.random() * pool.length)] : matches[Math.min(matches.length - 1, 2)];
    return { word: pick.word, points: pick.length, detail: pick.detail };
  }
  const mid = matches.filter((m) => m.length >= 3 && m.length <= 6);
  const pick = mid.length > 0 ? mid[Math.floor(Math.random() * mid.length)] : matches[matches.length - 1];
  return { word: pick.word, points: pick.length, detail: pick.detail };
}

const GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
let activeModelIndex = 0;
let fallbackCooldownUntil = 0;
const FALLBACK_COOLDOWN_MS = 5 * 60 * 1000;

function getPreferredModelOrder(): string[] {
  if (activeModelIndex !== 0 && Date.now() >= fallbackCooldownUntil) {
    activeModelIndex = 0;
  }
  const primary = GEMINI_MODELS[activeModelIndex];
  const rest = GEMINI_MODELS.filter((_, idx) => idx !== activeModelIndex);
  return [primary, ...rest];
}

function isTokenLimitError(status: number, message: string): boolean {
  if (status === 429) return true;
  return /token|max_tokens|resource_exhausted|quota|rate.?limit|limit|exceeded|too.?large|context|tpm|tpd|rpm|429/i.test(message);
}

async function callGeminiJson(apiKey: string, systemText: string, userText: string, responseSchema: unknown): Promise<Record<string, unknown>> {
  const modelOrder = getPreferredModelOrder();
  let lastErr: Error | null = null;
  for (let i = 0; i < modelOrder.length; i++) {
    const model = modelOrder[i];
    const thinkingLevel = model === 'gemini-3.1-flash-lite' ? 'MINIMAL' : 'LOW';
    const resp = await fetch(
      \`https://generativelanguage.googleapis.com/v1beta/models/\${model}:generateContent\`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'User-Agent': 'aistudio-build',
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemText }] },
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema,
            thinkingConfig: { thinkingLevel },
          },
        }),
      },
    );
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      const err = new Error(\`Gemini HTTP \${resp.status}\${txt ? \`: \${txt.slice(0, 140)}\` : ''}\`);
      lastErr = err;
      if (i + 1 < modelOrder.length && isTokenLimitError(resp.status, txt)) {
        const nextIdx = GEMINI_MODELS.indexOf(modelOrder[i + 1] as (typeof GEMINI_MODELS)[number]);
        if (nextIdx >= 0) {
          activeModelIndex = nextIdx;
          fallbackCooldownUntil = Date.now() + FALLBACK_COOLDOWN_MS;
        }
        continue;
      }
      throw err;
    }
    const data = (await resp.json()) as {
      candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string }> } }>;
    };
    const finishReason = data.candidates?.[0]?.finishReason;
    const raw = (data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '').trim();
    if (finishReason === 'MAX_TOKENS') {
      const err = new Error('TOKEN_LIMIT_EXCEEDED: MAX_TOKENS');
      lastErr = err;
      if (i + 1 < modelOrder.length) {
        const nextIdx = GEMINI_MODELS.indexOf(modelOrder[i + 1] as (typeof GEMINI_MODELS)[number]);
        if (nextIdx >= 0) {
          activeModelIndex = nextIdx;
          fallbackCooldownUntil = Date.now() + FALLBACK_COOLDOWN_MS;
        }
        continue;
      }
      throw err;
    }
    if (!raw) throw new Error('Gemini devolvió una respuesta vacía.');
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch (parseErr) {
      lastErr = parseErr instanceof Error ? parseErr : new Error('JSON inválido desde Gemini.');
      if (i + 1 < modelOrder.length) {
        const nextIdx = GEMINI_MODELS.indexOf(modelOrder[i + 1] as (typeof GEMINI_MODELS)[number]);
        if (nextIdx >= 0) {
          activeModelIndex = nextIdx;
          fallbackCooldownUntil = Date.now() + FALLBACK_COOLDOWN_MS;
        }
        continue;
      }
      throw lastErr;
    }
  }
  throw lastErr ?? new Error('Error al consultar Gemini.');
}

export async function onRequestPost(context: {
  request: Request;
  env: { GEMINI_API_KEY?: string };
}): Promise<Response> {
  try {
    const body = (await context.request.json().catch(() => ({}))) as {
      word?: unknown;
      rackLetters?: unknown;
      includeSuggestions?: unknown;
      cpuDifficulty?: unknown;
    };
    if (typeof body.word !== 'string') {
      return Response.json({ error: 'Debes enviar una palabra de texto.' }, { status: 400 });
    }
    const rack = Array.isArray(body.rackLetters)
      ? body.rackLetters
          .filter((item): item is string => typeof item === 'string')
          .map((s) => normalizeSpanishWord(s))
          .filter((s) => /^[A-ZÑ]$/.test(s))
      : [];
    const wantRackWords = body.includeSuggestions === true && rack.length >= 2;
    const cpuDifficulty =
      body.cpuDifficulty === 'aprendiz' ||
      body.cpuDifficulty === 'concursante' ||
      body.cpuDifficulty === 'maestro'
        ? body.cpuDifficulty
        : undefined;

    const normalized = normalizeSpanishWord(body.word);
    if (normalized.length < 2 || normalized.length > 20 || !/^[A-ZÑ]+$/.test(normalized)) {
      return Response.json({
        ok: true,
        word: normalized,
        valid: false,
        reason: 'La palabra debe contener al menos 2 letras españolas válidas.',
      });
    }
    if (rack.length > 0 && !canFormFromRack(normalized, rack)) {
      return Response.json({
        ok: true,
        word: normalized,
        valid: false,
        reason: 'La palabra usa letras que no estaban disponibles en el atril.',
      });
    }
    const apiKey = context.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return Response.json(
        { error: 'Falta GEMINI_API_KEY en Cloudflare Pages (Settings > Environment variables).' },
        { status: 503 },
      );
    }

    const prompt = wantRackWords
      ? \`1) Verifica si la palabra española "\${normalized}" es válida según las reglas oficiales del concurso Cifras y Letras (España / RAE).\\n2) Además, a partir únicamente de estas \${rack.length} fichas disponibles [\${rack.join(', ')}] (cada ficha puede usarse como máximo una vez), sugiere hasta 12 palabras españolas válidas reales.\`
      : \`Verifica si la palabra española "\${normalized}" es válida según las reglas oficiales del concurso Cifras y Letras (España / RAE).\`;

    const responseSchema = wantRackWords
      ? {
          type: 'OBJECT',
          properties: {
            valid: { type: 'BOOLEAN' },
            reason: { type: 'STRING' },
            suggestions: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  word: { type: 'STRING' },
                  detail: { type: 'STRING' },
                },
                required: ['word', 'detail'],
              },
            },
          },
          required: ['valid', 'reason', 'suggestions'],
        }
      : {
          type: 'OBJECT',
          properties: {
            valid: { type: 'BOOLEAN' },
            reason: { type: 'STRING' },
          },
          required: ['valid', 'reason'],
        };

    const parsed = await callGeminiJson(
      apiKey,
      'Eres el juez lingüístico oficial de Cifras y Letras España. Responde únicamente en JSON validando si la palabra existe en el español estándar (DRAE/RAE). Tu explicación ("reason") debe ir en español natural y ser breve (máximo 14 palabras).',
      prompt,
      responseSchema,
    );
    const bestWords = wantRackWords ? sanitizeRackSuggestions(parsed.suggestions, rack) : undefined;
    return Response.json(
      {
        ok: true,
        word: normalized,
        valid: Boolean(parsed.valid),
        reason:
          typeof parsed.reason === 'string' && parsed.reason.trim()
            ? parsed.reason.trim()
            : 'Verificación completada.',
        bestWords,
        cpuPlay: bestWords ? pickCpuFromSuggestions(bestWords, cpuDifficulty) : undefined,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error interno.';
    return Response.json({ error: msg }, { status: 500 });
  }
}
`;

  const pagesSolveRackFn = `type CpuDifficulty = 'aprendiz' | 'concursante' | 'maestro';

interface RackWordMatch {
  word: string;
  length: number;
  detail: string;
  category: 'base';
}

function normalizeSpanishWord(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[ÁÀÄÂ]/g, 'A')
    .replace(/[ÉÈËÊ]/g, 'E')
    .replace(/[ÍÌÏÎ]/g, 'I')
    .replace(/[ÓÒÖÔ]/g, 'O')
    .replace(/[ÚÙÜÛ]/g, 'U');
}

function canFormFromRack(word: string, rack: string[]): boolean {
  const pool = new Map<string, number>();
  for (const ch of rack) {
    const norm = normalizeSpanishWord(ch);
    pool.set(norm, (pool.get(norm) ?? 0) + 1);
  }
  for (const ch of word) {
    const rem = pool.get(ch) ?? 0;
    if (rem <= 0) return false;
    pool.set(ch, rem - 1);
  }
  return true;
}

function sanitizeRackSuggestions(rawList: unknown, rack: string[]): RackWordMatch[] {
  if (!Array.isArray(rawList) || rack.length === 0) return [];
  const seen = new Set<string>();
  const out: RackWordMatch[] = [];
  for (const item of rawList) {
    const rec = item as { word?: unknown; detail?: unknown };
    if (typeof rec?.word !== 'string') continue;
    const norm = normalizeSpanishWord(rec.word).replace(/[^A-ZÑ]/g, '');
    if (norm.length < 2 || norm.length > rack.length || seen.has(norm) || !canFormFromRack(norm, rack)) continue;
    seen.add(norm);
    out.push({
      word: norm,
      length: norm.length,
      detail: typeof rec.detail === 'string' && rec.detail.trim() ? rec.detail.trim() : 'palabra española verificada',
      category: 'base',
    });
  }
  return out.sort((a, b) => b.length - a.length || a.word.localeCompare(b.word, 'es'));
}

function pickCpuFromSuggestions(matches: RackWordMatch[], difficulty?: CpuDifficulty) {
  if (!difficulty) return undefined;
  if (matches.length === 0) return { word: '-', points: 0, detail: 'Sin palabra válida' };
  if (difficulty === 'maestro') {
    const best = matches[0];
    return { word: best.word, points: best.length, detail: best.detail };
  }
  if (difficulty === 'concursante') {
    const targetLen = Math.max(4, matches[0].length - (Math.random() < 0.6 ? 1 : 2));
    const pool = matches.filter((m) => m.length >= targetLen - 1 && m.length <= targetLen + 1);
    const pick = pool.length > 0 ? pool[Math.floor(Math.random() * pool.length)] : matches[Math.min(matches.length - 1, 2)];
    return { word: pick.word, points: pick.length, detail: pick.detail };
  }
  const mid = matches.filter((m) => m.length >= 3 && m.length <= 6);
  const pick = mid.length > 0 ? mid[Math.floor(Math.random() * mid.length)] : matches[matches.length - 1];
  return { word: pick.word, points: pick.length, detail: pick.detail };
}

const GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
let activeModelIndex = 0;
let fallbackCooldownUntil = 0;
const FALLBACK_COOLDOWN_MS = 5 * 60 * 1000;

function getPreferredModelOrder(): string[] {
  if (activeModelIndex !== 0 && Date.now() >= fallbackCooldownUntil) {
    activeModelIndex = 0;
  }
  const primary = GEMINI_MODELS[activeModelIndex];
  const rest = GEMINI_MODELS.filter((_, idx) => idx !== activeModelIndex);
  return [primary, ...rest];
}

function isTokenLimitError(status: number, message: string): boolean {
  if (status === 429) return true;
  return /token|max_tokens|resource_exhausted|quota|rate.?limit|limit|exceeded|too.?large|context|tpm|tpd|rpm|429/i.test(message);
}

async function callGeminiJson(apiKey: string, systemText: string, userText: string, responseSchema: unknown): Promise<Record<string, unknown>> {
  const modelOrder = getPreferredModelOrder();
  let lastErr: Error | null = null;
  for (let i = 0; i < modelOrder.length; i++) {
    const model = modelOrder[i];
    const thinkingLevel = model === 'gemini-3.1-flash-lite' ? 'MINIMAL' : 'LOW';
    const resp = await fetch(
      \`https://generativelanguage.googleapis.com/v1beta/models/\${model}:generateContent\`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'User-Agent': 'aistudio-build',
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemText }] },
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema,
            thinkingConfig: { thinkingLevel },
          },
        }),
      },
    );
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      const err = new Error(\`Gemini HTTP \${resp.status}\${txt ? \`: \${txt.slice(0, 140)}\` : ''}\`);
      lastErr = err;
      if (i + 1 < modelOrder.length && isTokenLimitError(resp.status, txt)) {
        const nextIdx = GEMINI_MODELS.indexOf(modelOrder[i + 1] as (typeof GEMINI_MODELS)[number]);
        if (nextIdx >= 0) {
          activeModelIndex = nextIdx;
          fallbackCooldownUntil = Date.now() + FALLBACK_COOLDOWN_MS;
        }
        continue;
      }
      throw err;
    }
    const data = (await resp.json()) as {
      candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string }> } }>;
    };
    const finishReason = data.candidates?.[0]?.finishReason;
    const raw = (data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '').trim();
    if (finishReason === 'MAX_TOKENS') {
      const err = new Error('TOKEN_LIMIT_EXCEEDED: MAX_TOKENS');
      lastErr = err;
      if (i + 1 < modelOrder.length) {
        const nextIdx = GEMINI_MODELS.indexOf(modelOrder[i + 1] as (typeof GEMINI_MODELS)[number]);
        if (nextIdx >= 0) {
          activeModelIndex = nextIdx;
          fallbackCooldownUntil = Date.now() + FALLBACK_COOLDOWN_MS;
        }
        continue;
      }
      throw err;
    }
    if (!raw) throw new Error('Gemini devolvió una respuesta vacía.');
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch (parseErr) {
      lastErr = parseErr instanceof Error ? parseErr : new Error('JSON inválido desde Gemini.');
      if (i + 1 < modelOrder.length) {
        const nextIdx = GEMINI_MODELS.indexOf(modelOrder[i + 1] as (typeof GEMINI_MODELS)[number]);
        if (nextIdx >= 0) {
          activeModelIndex = nextIdx;
          fallbackCooldownUntil = Date.now() + FALLBACK_COOLDOWN_MS;
        }
        continue;
      }
      throw lastErr;
    }
  }
  throw lastErr ?? new Error('Error al consultar Gemini.');
}

export async function onRequestPost(context: {
  request: Request;
  env: { GEMINI_API_KEY?: string };
}): Promise<Response> {
  try {
    const body = (await context.request.json().catch(() => ({}))) as {
      rackLetters?: unknown;
      cpuDifficulty?: unknown;
    };
    const rack = Array.isArray(body.rackLetters)
      ? body.rackLetters
          .filter((item): item is string => typeof item === 'string')
          .map((s) => normalizeSpanishWord(s))
          .filter((s) => /^[A-ZÑ]$/.test(s))
      : [];
    if (rack.length < 2 || rack.length > 10) {
      return Response.json({ error: 'Debes enviar un atril de entre 2 y 10 letras válidas.' }, { status: 400 });
    }
    const cpuDifficulty =
      body.cpuDifficulty === 'aprendiz' ||
      body.cpuDifficulty === 'concursante' ||
      body.cpuDifficulty === 'maestro'
        ? body.cpuDifficulty
        : undefined;
    const apiKey = context.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return Response.json(
        { error: 'Falta GEMINI_API_KEY en Cloudflare Pages (Settings > Environment variables).' },
        { status: 503 },
      );
    }
    const parsed = await callGeminiJson(
      apiKey,
      'Eres el juez experto de Cifras y Letras España. Devuelve únicamente un JSON con palabras españolas reales del diccionario oficial formables estrictamente con las letras del atril dado sin repetir más fichas de las disponibles.',
      \`Dado este atril de \${rack.length} fichas de Cifras y Letras España: [\${rack.join(', ')}], encuentra hasta 16 palabras españolas reales y válidas en la RAE.\`,
      {
        type: 'OBJECT',
        properties: {
          suggestions: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                word: { type: 'STRING' },
                detail: { type: 'STRING' },
              },
              required: ['word', 'detail'],
            },
          },
        },
        required: ['suggestions'],
      },
    );
    const bestWords = sanitizeRackSuggestions(parsed.suggestions, rack);
    return Response.json(
      {
        ok: true,
        bestWords,
        cpuPlay: pickCpuFromSuggestions(bestWords, cpuDifficulty),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error interno.';
    return Response.json({ error: msg }, { status: 500 });
  }
}
`;

  const pagesAuthRegisterFn = `export async function onRequestPost(context: { request: Request }): Promise<Response> {
  try {
    const body = (await context.request.json().catch(() => ({}))) as { displayName?: string; email?: string; password?: string };
    const displayName = (body.displayName || '').trim().slice(0, 40) || 'Concursante';
    const email = (body.email || '').trim().toLowerCase().slice(0, 160);
    const uid = 'usr_cf_' + crypto.randomUUID().slice(0, 10);
    const profile = {
      uid,
      displayName,
      email: email || 'concursante@cl.tv',
      provider: 'email',
      avatarColor: 'cyan',
      totalPoints: 0,
      roundsPlayed: 0,
      gamesPlayed: 0,
      exactCifrasCount: 0,
      longestWord: '',
      multiplayerWins: 0,
    };
    return Response.json({ ok: true, token: 'cf_' + uid + '_' + Date.now(), profile }, { status: 201 });
  } catch (err) {
    return Response.json({ error: 'Error al registrar.' }, { status: 500 });
  }
}
`;

  const pagesAuthLoginFn = `export async function onRequestPost(context: { request: Request }): Promise<Response> {
  try {
    const body = (await context.request.json().catch(() => ({}))) as { email?: string };
    const email = (body.email || '').trim().toLowerCase();
    const fallbackName = email.split('@')[0] || 'Concursante';
    const uid = 'usr_cf_' + email.replace(/[^a-z0-9]/g, '_').slice(0, 16);
    return Response.json({
      ok: true,
      token: 'cf_' + uid + '_' + Date.now(),
      profile: {
        uid,
        displayName: fallbackName.charAt(0).toUpperCase() + fallbackName.slice(1),
        email: email || 'concursante@cl.tv',
        provider: 'email',
        avatarColor: 'cyan',
        totalPoints: 0,
        roundsPlayed: 0,
        gamesPlayed: 0,
        exactCifrasCount: 0,
        longestWord: '',
        multiplayerWins: 0,
      },
    });
  } catch {
    return Response.json({ error: 'Error al iniciar sesión.' }, { status: 500 });
  }
}
`;

  const pagesAuthQuickFn = `export async function onRequestPost(context: { request: Request }): Promise<Response> {
  try {
    const body = (await context.request.json().catch(() => ({}))) as { displayName?: string; avatarColor?: string };
    const displayName = (body.displayName || '').trim().slice(0, 32) || 'Invitado';
    const uid = 'usr_qck_' + crypto.randomUUID().slice(0, 10);
    return Response.json({
      ok: true,
      token: 'cf_qck_' + uid + '_' + Date.now(),
      profile: {
        uid,
        displayName,
        email: (displayName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'invitado') + '@invitado.local',
        provider: 'quick',
        avatarColor: body.avatarColor || 'cyan',
        totalPoints: 0,
        roundsPlayed: 0,
        gamesPlayed: 0,
        exactCifrasCount: 0,
        longestWord: '',
        multiplayerWins: 0,
      },
    });
  } catch {
    return Response.json({ error: 'Error de acceso rápido.' }, { status: 500 });
  }
}
`;

  const pagesAuthProfileFn = `export async function onRequestPatch(context: { request: Request }): Promise<Response> {
  const body = (await context.request.json().catch(() => ({}))) as Record<string, unknown>;
  return Response.json({
    ok: true,
    profile: {
      uid: 'usr_cf_active',
      displayName: 'Concursante',
      email: 'concursante@cl.tv',
      provider: 'email',
      avatarColor: 'cyan',
      totalPoints: 0,
      roundsPlayed: 0,
      gamesPlayed: 0,
      exactCifrasCount: 0,
      longestWord: '',
      multiplayerWins: 0,
      ...body,
    },
  });
}
`;

  const pagesMultiplayerCatchallFn = `const edgeRooms: Record<string, any> = {};
export async function onRequest(context: { request: Request }): Promise<Response> {
  const { request } = context;
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' } });
  }
  const auth = request.headers.get('Authorization') || '';
  const callerUid = 'usr_' + (auth ? auth.slice(0, 12) : Date.now().toString(36));
  if (method === 'POST' && url.pathname === '/api/multiplayer/rooms') {
    const body = (await request.json().catch(() => ({}))) as any;
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    const room = { roomPin: pin, hostUid: callerUid, hostName: body.hostName || 'Anfitrión', title: body.title || 'Plató', status: 'lobby', totalRounds: body.totalRounds || 6, roundIndex: 0, roundPhase: 'cifras', cifrasSeconds: body.cifrasSeconds || 40, letrasSeconds: body.letrasSeconds || 30, roundStartedAtMs: 0, roundEndsAtMs: 0, target: 0, numbers: [], letters: [], bestPossible: '' };
    const player = { uid: callerUid, roomPin: pin, hostUid: callerUid, displayName: body.hostName || 'Anfitrión', avatarColor: body.avatarColor || 'cyan', score: 0, lastRoundPoints: 0, lastRoundAnswer: '', lastRoundDetail: '', lastSubmittedRound: -1, streak: 0 };
    edgeRooms[pin] = { room, players: { [callerUid]: player }, submissions: {} };
    return Response.json({ ok: true, roomPin: pin, room, players: [player], mySubmission: null, hostSubmissions: [] }, { status: 201 });
  }
  const match = url.pathname.match(/^\\/api\\/multiplayer\\/rooms\\/([0-9]{6})(\\/.*)?$/);
  if (!match) return Response.json({ error: 'Ruta no encontrada' }, { status: 404 });
  const pin = match[1];
  const sub = match[2] || '';
  let stored = edgeRooms[pin];
  if (!stored) {
    const room = { roomPin: pin, hostUid: callerUid, hostName: 'Anfitrión', title: 'Sala ' + pin, status: 'lobby', totalRounds: 6, roundIndex: 0, roundPhase: 'cifras', cifrasSeconds: 40, letrasSeconds: 30, roundStartedAtMs: 0, roundEndsAtMs: 0, target: 0, numbers: [], letters: [], bestPossible: '' };
    stored = { room, players: {}, submissions: {} };
    edgeRooms[pin] = stored;
  }
  if (method === 'POST' && sub === '/join') {
    const body = (await request.json().catch(() => ({}))) as any;
    const p = { uid: callerUid, roomPin: pin, hostUid: stored.room.hostUid, displayName: body.displayName || 'Concursante', avatarColor: body.avatarColor || 'amber', score: 0, lastRoundPoints: 0, lastRoundAnswer: '', lastRoundDetail: '', lastSubmittedRound: -1, streak: 0 };
    stored.players[callerUid] = p;
    return Response.json({ room: stored.room, players: Object.values(stored.players), mySubmission: null, hostSubmissions: [] });
  }
  if (method === 'GET' && (sub === '/state' || sub === '')) {
    return Response.json({ room: stored.room, players: Object.values(stored.players), mySubmission: stored.submissions[stored.room.roundIndex + '_' + callerUid] || null, hostSubmissions: [] });
  }
  if (method === 'GET' && sub === '/stream') {
    return new Response('event: state\\ndata: ' + JSON.stringify({ room: stored.room, players: Object.values(stored.players), mySubmission: null, hostSubmissions: [] }) + '\\n\\n', { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache' } });
  }
  if (method === 'POST' && sub === '/start-round') {
    const body = (await request.json().catch(() => ({}))) as any;
    stored.room.status = 'playing';
    stored.room.roundIndex = body.roundIndex || 0;
    stored.room.roundPhase = (body.roundIndex || 0) % 2 === 0 ? 'cifras' : 'letras';
    stored.room.target = body.target || 500;
    stored.room.numbers = body.numbers || [];
    stored.room.letters = body.letters || [];
    stored.room.roundStartedAtMs = Date.now();
    stored.room.roundEndsAtMs = Date.now() + 40000;
    return Response.json({ room: stored.room, players: Object.values(stored.players), mySubmission: null, hostSubmissions: [] });
  }
  if (method === 'POST' && sub === '/submit') {
    const body = (await request.json().catch(() => ({}))) as any;
    const s = { uid: callerUid, roomPin: pin, hostUid: stored.room.hostUid, roundIndex: stored.room.roundIndex, phase: stored.room.roundPhase, answer: body.answer || '', numericValue: body.numericValue || 0, points: body.points || 0, detail: body.detail || '', elapsedMs: body.elapsedMs || 0 };
    stored.submissions[stored.room.roundIndex + '_' + callerUid] = s;
    return Response.json({ ok: true, submission: s });
  }
  if (method === 'POST' && sub === '/finalize') {
    const body = (await request.json().catch(() => ({}))) as any;
    stored.room.status = 'round_results';
    stored.room.bestPossible = body.bestPossible || '';
    for (const p of Object.values(stored.players) as any[]) {
      const s = stored.submissions[stored.room.roundIndex + '_' + p.uid];
      if (s) { p.score += s.points; p.lastRoundPoints = s.points; p.lastRoundAnswer = s.answer; p.lastRoundDetail = s.detail; }
    }
    return Response.json({ room: stored.room, players: Object.values(stored.players), mySubmission: null, hostSubmissions: [] });
  }
  if (method === 'POST' && sub === '/finish') {
    stored.room.status = 'finished';
    return Response.json({ room: stored.room, players: Object.values(stored.players), mySubmission: null, hostSubmissions: [] });
  }
  return Response.json({ ok: true });
}
`;

  entries.push({ name: 'index.html', data: encoder.encode(indexHtml) });
  entries.push({
    name: 'manifest.webmanifest',
    data: encoder.encode(manifestJson),
  });
  entries.push({ name: 'sw.js', data: encoder.encode(swJs) });
  entries.push({ name: '_headers', data: encoder.encode(headersTxt) });
  entries.push({
    name: 'functions/api/health.ts',
    data: encoder.encode(pagesHealthFn),
  });
  entries.push({
    name: 'functions/api/verify-word.ts',
    data: encoder.encode(pagesVerifyWordFn),
  });
  entries.push({
    name: 'functions/api/solve-rack.ts',
    data: encoder.encode(pagesSolveRackFn),
  });
  entries.push({
    name: 'functions/api/auth/register.ts',
    data: encoder.encode(pagesAuthRegisterFn),
  });
  entries.push({
    name: 'functions/api/auth/login.ts',
    data: encoder.encode(pagesAuthLoginFn),
  });
  entries.push({
    name: 'functions/api/auth/quick.ts',
    data: encoder.encode(pagesAuthQuickFn),
  });
  entries.push({
    name: 'functions/api/auth/profile.ts',
    data: encoder.encode(pagesAuthProfileFn),
  });
  entries.push({
    name: 'functions/api/multiplayer/[[catchall]].ts',
    data: encoder.encode(pagesMultiplayerCatchallFn),
  });
  entries.push({ name: 'assets/app.js', data: jsBytes });
  entries.push({ name: 'assets/app.css', data: cssBytes });

  for (const chunk of chunks) {
    entries.push({ name: `assets/${chunk.name}`, data: chunk.data });
  }

  for (const [src, dest] of [
    [
      './assets/aistudio/cabecera.mp4',
      'assets/aistudio/cabecera.mp4',
    ],
    [
      './assets/aistudio/Lsound_c7ca658e.mp3',
      'assets/aistudio/Lsound_c7ca658e.mp3',
    ],
    [
      './assets/aistudio/Csound_66055636.mp3',
      'assets/aistudio/Csound_66055636.mp3',
    ],
    [
      './assets/aistudio/button-gong_26dfc93d.mp3',
      'assets/aistudio/button-gong_26dfc93d.mp3',
    ],
    [
      './assets/aistudio/infinite-loop_8ae8f147.mp3',
      'assets/aistudio/infinite-loop_8ae8f147.mp3',
    ],
    ['./icon.ico', 'icon.ico'],
    ['./icon.svg', 'icon.svg'],
    ['./apple-touch-icon.png', 'apple-touch-icon.png'],
    ['./pwa-192x192.png', 'pwa-192x192.png'],
    ['./pwa-512x512.png', 'pwa-512x512.png'],
    ['./pwa-maskable-512x512.png', 'pwa-maskable-512x512.png'],
  ]) {
    const data = await fetchBinary(src);
    if (data) entries.push({ name: dest, data });
  }

  const zipBlob = buildZipBlob(entries);
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'cifras-y-letras-cloudflare.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return { ok: true };
}

export async function exportCloudflareWorkersZip(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const encoder = new TextEncoder();
  const bundle = await resolveBuiltBundle();
  if (!bundle) {
    return {
      ok: false,
      error:
        'Disponible tras compilar para producción (npm run build).',
    };
  }

  const { jsBytes, cssBytes, chunks } = bundle;
  const entries: ZipEntry[] = [];

  const wranglerToml = `name = "cifras-y-letras-tv"
main = "cloudflare/worker.ts"
compatibility_date = "2026-11-01"
workers_dev = true

[assets]
directory = "./dist"
binding = "ASSETS"
html_handling = "auto-trailing-slash"
not_found_handling = "single-page-application"

[observability]
enabled = true
`;

  const workerTs = `export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  GEMINI_API_KEY?: string;
}

type CpuDifficulty = 'aprendiz' | 'concursante' | 'maestro';

interface RackWordMatch {
  word: string;
  length: number;
  detail: string;
  category: 'base';
}

function normalizeSpanishWord(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[ÁÀÄÂ]/g, 'A')
    .replace(/[ÉÈËÊ]/g, 'E')
    .replace(/[ÍÌÏÎ]/g, 'I')
    .replace(/[ÓÒÖÔ]/g, 'O')
    .replace(/[ÚÙÜÛ]/g, 'U');
}

function canFormFromRack(word: string, rack: string[]): boolean {
  const pool = new Map<string, number>();
  for (const ch of rack) {
    const norm = normalizeSpanishWord(ch);
    pool.set(norm, (pool.get(norm) ?? 0) + 1);
  }
  for (const ch of word) {
    const rem = pool.get(ch) ?? 0;
    if (rem <= 0) return false;
    pool.set(ch, rem - 1);
  }
  return true;
}

function sanitizeRackSuggestions(rawList: unknown, rack: string[]): RackWordMatch[] {
  if (!Array.isArray(rawList) || rack.length === 0) return [];
  const seen = new Set<string>();
  const out: RackWordMatch[] = [];
  for (const item of rawList) {
    const rec = item as { word?: unknown; detail?: unknown };
    if (typeof rec?.word !== 'string') continue;
    const norm = normalizeSpanishWord(rec.word).replace(/[^A-ZÑ]/g, '');
    if (norm.length < 2 || norm.length > rack.length || seen.has(norm) || !canFormFromRack(norm, rack)) continue;
    seen.add(norm);
    out.push({
      word: norm,
      length: norm.length,
      detail: typeof rec.detail === 'string' && rec.detail.trim() ? rec.detail.trim() : 'palabra española verificada',
      category: 'base',
    });
  }
  return out.sort((a, b) => b.length - a.length || a.word.localeCompare(b.word, 'es'));
}

function pickCpuFromSuggestions(matches: RackWordMatch[], difficulty?: CpuDifficulty) {
  if (!difficulty) return undefined;
  if (matches.length === 0) return { word: '-', points: 0, detail: 'Sin palabra válida' };
  if (difficulty === 'maestro') {
    const best = matches[0];
    return { word: best.word, points: best.length, detail: best.detail };
  }
  if (difficulty === 'concursante') {
    const targetLen = Math.max(4, matches[0].length - (Math.random() < 0.6 ? 1 : 2));
    const pool = matches.filter((m) => m.length >= targetLen - 1 && m.length <= targetLen + 1);
    const pick = pool.length > 0 ? pool[Math.floor(Math.random() * pool.length)] : matches[Math.min(matches.length - 1, 2)];
    return { word: pick.word, points: pick.length, detail: pick.detail };
  }
  const mid = matches.filter((m) => m.length >= 3 && m.length <= 6);
  const pick = mid.length > 0 ? mid[Math.floor(Math.random() * mid.length)] : matches[matches.length - 1];
  return { word: pick.word, points: pick.length, detail: pick.detail };
}

const GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
let activeModelIndex = 0;
let fallbackCooldownUntil = 0;
const FALLBACK_COOLDOWN_MS = 5 * 60 * 1000;

function getPreferredModelOrder(): string[] {
  if (activeModelIndex !== 0 && Date.now() >= fallbackCooldownUntil) {
    activeModelIndex = 0;
  }
  const primary = GEMINI_MODELS[activeModelIndex];
  const rest = GEMINI_MODELS.filter((_, idx) => idx !== activeModelIndex);
  return [primary, ...rest];
}

function isTokenLimitError(status: number, message: string): boolean {
  if (status === 429) return true;
  return /token|max_tokens|resource_exhausted|quota|rate.?limit|limit|exceeded|too.?large|context|tpm|tpd|rpm|429/i.test(message);
}

async function callGeminiJson(apiKey: string, systemText: string, userText: string, responseSchema: unknown) {
  const modelOrder = getPreferredModelOrder();
  let lastErr: Error | null = null;
  for (let i = 0; i < modelOrder.length; i++) {
    const model = modelOrder[i];
    const thinkingLevel = model === 'gemini-3.1-flash-lite' ? 'MINIMAL' : 'LOW';
    const resp = await fetch(
      \`https://generativelanguage.googleapis.com/v1beta/models/\${model}:generateContent\`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'User-Agent': 'aistudio-build',
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemText }] },
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema,
            thinkingConfig: { thinkingLevel },
          },
        }),
      },
    );
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      const err = new Error(\`Gemini HTTP \${resp.status}\${txt ? \`: \${txt.slice(0, 140)}\` : ''}\`);
      lastErr = err;
      if (i + 1 < modelOrder.length && isTokenLimitError(resp.status, txt)) {
        const nextIdx = GEMINI_MODELS.indexOf(modelOrder[i + 1] as (typeof GEMINI_MODELS)[number]);
        if (nextIdx >= 0) {
          activeModelIndex = nextIdx;
          fallbackCooldownUntil = Date.now() + FALLBACK_COOLDOWN_MS;
        }
        continue;
      }
      throw err;
    }
    const data = (await resp.json()) as {
      candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string }> } }>;
    };
    const finishReason = data.candidates?.[0]?.finishReason;
    const raw = (data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '').trim();
    if (finishReason === 'MAX_TOKENS') {
      const err = new Error('TOKEN_LIMIT_EXCEEDED: MAX_TOKENS');
      lastErr = err;
      if (i + 1 < modelOrder.length) {
        const nextIdx = GEMINI_MODELS.indexOf(modelOrder[i + 1] as (typeof GEMINI_MODELS)[number]);
        if (nextIdx >= 0) {
          activeModelIndex = nextIdx;
          fallbackCooldownUntil = Date.now() + FALLBACK_COOLDOWN_MS;
        }
        continue;
      }
      throw err;
    }
    if (!raw) throw new Error('Gemini devolvió una respuesta vacía.');
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch (parseErr) {
      lastErr = parseErr instanceof Error ? parseErr : new Error('JSON inválido desde Gemini.');
      if (i + 1 < modelOrder.length) {
        const nextIdx = GEMINI_MODELS.indexOf(modelOrder[i + 1] as (typeof GEMINI_MODELS)[number]);
        if (nextIdx >= 0) {
          activeModelIndex = nextIdx;
          fallbackCooldownUntil = Date.now() + FALLBACK_COOLDOWN_MS;
        }
        continue;
      }
      throw lastErr;
    }
  }
  throw lastErr ?? new Error('Error al consultar Gemini.');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/health') {
      return Response.json({
        ok: true,
        app: 'Cifras y Letras TV',
        runtime: 'cloudflare-workers',
        geminiConfigured: Boolean(env.GEMINI_API_KEY?.trim()),
        timestamp: new Date().toISOString(),
      });
    }
    if (url.pathname === '/api/verify-word' && request.method === 'POST') {
      const apiKey = env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        return Response.json(
          { error: 'Falta GEMINI_API_KEY en el Worker (wrangler secret put GEMINI_API_KEY).' },
          { status: 503 },
        );
      }
      const body = (await request.json().catch(() => ({}))) as {
        word?: unknown;
        rackLetters?: unknown;
        includeSuggestions?: unknown;
        cpuDifficulty?: unknown;
      };
      if (typeof body.word !== 'string') {
        return Response.json({ error: 'Debes enviar una palabra de texto.' }, { status: 400 });
      }
      const rack = Array.isArray(body.rackLetters)
        ? body.rackLetters
            .filter((item): item is string => typeof item === 'string')
            .map((s) => normalizeSpanishWord(s))
            .filter((s) => /^[A-ZÑ]$/.test(s))
        : [];
      const wantRackWords = body.includeSuggestions === true && rack.length >= 2;
      const cpuDifficulty =
        body.cpuDifficulty === 'aprendiz' ||
        body.cpuDifficulty === 'concursante' ||
        body.cpuDifficulty === 'maestro'
          ? body.cpuDifficulty
          : undefined;
      const word = normalizeSpanishWord(body.word);
      if (word.length < 2 || word.length > 20 || !/^[A-ZÑ]+$/.test(word)) {
        return Response.json({ ok: true, word, valid: false, reason: 'La palabra debe contener al menos 2 letras españolas válidas.' });
      }
      if (rack.length > 0 && !canFormFromRack(word, rack)) {
        return Response.json({ ok: true, word, valid: false, reason: 'La palabra usa letras que no estaban disponibles en el atril.' });
      }
      const prompt = wantRackWords
        ? \`1) Verifica si la palabra española "\${word}" es válida en Cifras y Letras España.\\n2) Además, a partir únicamente de [\${rack.join(', ')}], sugiere hasta 12 palabras españolas válidas reales.\`
        : \`Verifica si la palabra española "\${word}" es válida en Cifras y Letras España.\`;
      const schema = wantRackWords
        ? {
            type: 'OBJECT',
            properties: {
              valid: { type: 'BOOLEAN' },
              reason: { type: 'STRING' },
              suggestions: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: { word: { type: 'STRING' }, detail: { type: 'STRING' } },
                  required: ['word', 'detail'],
                },
              },
            },
            required: ['valid', 'reason', 'suggestions'],
          }
        : {
            type: 'OBJECT',
            properties: { valid: { type: 'BOOLEAN' }, reason: { type: 'STRING' } },
            required: ['valid', 'reason'],
          };
      const parsed = await callGeminiJson(
        apiKey,
        'Eres el juez lingüístico oficial de Cifras y Letras España. Responde únicamente en JSON.',
        prompt,
        schema,
      );
      const bestWords = wantRackWords ? sanitizeRackSuggestions(parsed.suggestions, rack) : undefined;
      return Response.json({
        ok: true,
        word,
        valid: Boolean(parsed.valid),
        reason: typeof parsed.reason === 'string' ? parsed.reason : 'Verificación completada.',
        bestWords,
        cpuPlay: bestWords ? pickCpuFromSuggestions(bestWords, cpuDifficulty) : undefined,
      });
    }
    if (url.pathname === '/api/solve-rack' && request.method === 'POST') {
      const apiKey = env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        return Response.json(
          { error: 'Falta GEMINI_API_KEY en el Worker (wrangler secret put GEMINI_API_KEY).' },
          { status: 503 },
        );
      }
      const body = (await request.json().catch(() => ({}))) as {
        rackLetters?: unknown;
        cpuDifficulty?: unknown;
      };
      const rack = Array.isArray(body.rackLetters)
        ? body.rackLetters
            .filter((item): item is string => typeof item === 'string')
            .map((s) => normalizeSpanishWord(s))
            .filter((s) => /^[A-ZÑ]$/.test(s))
        : [];
      if (rack.length < 2 || rack.length > 10) {
        return Response.json({ error: 'Debes enviar un atril de entre 2 y 10 letras válidas.' }, { status: 400 });
      }
      const cpuDifficulty =
        body.cpuDifficulty === 'aprendiz' ||
        body.cpuDifficulty === 'concursante' ||
        body.cpuDifficulty === 'maestro'
          ? body.cpuDifficulty
          : undefined;
      const parsed = await callGeminiJson(
        apiKey,
        'Eres el juez experto de Cifras y Letras España. Devuelve únicamente JSON con palabras españolas reales formables con el atril.',
        \`Dado este atril de \${rack.length} fichas: [\${rack.join(', ')}], encuentra hasta 16 palabras españolas reales y válidas.\`,
        {
          type: 'OBJECT',
          properties: {
            suggestions: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: { word: { type: 'STRING' }, detail: { type: 'STRING' } },
                required: ['word', 'detail'],
              },
            },
          },
          required: ['suggestions'],
        },
      );
      const bestWords = sanitizeRackSuggestions(parsed.suggestions, rack);
      return Response.json({
        ok: true,
        bestWords,
        cpuPlay: pickCpuFromSuggestions(bestWords, cpuDifficulty),
      });
    }
    if (url.pathname === '/api/daily-challenge') {
      const now = new Date();
      const dateKey = now.toISOString().slice(0, 10);
      return Response.json({
        ok: true,
        dateKey,
        cifrasSeed: \`cifras_\${dateKey}\`,
        letrasSeed: \`letras_\${dateKey}\`,
      });
    }
    const res = await env.ASSETS.fetch(request);
    const headers = new Headers(res.headers);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (url.pathname === '/sw.js' || url.pathname === '/manifest.webmanifest') {
      headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    } else if (url.pathname.startsWith('/assets/aistudio/') && url.pathname.endsWith('.mp4')) {
      headers.set('Content-Type', 'video/mp4');
      headers.set('Cache-Control', 'public, max-age=86400');
    } else if (url.pathname.startsWith('/assets/aistudio/') && url.pathname.endsWith('.mp3')) {
      headers.set('Content-Type', 'audio/mpeg');
      headers.set('Cache-Control', 'public, max-age=86400');
    }
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  },
};
`;

  const pkgJson = JSON.stringify(
    {
      name: 'cifras-y-letras-tv-worker',
      private: true,
      version: '1.0.0',
      scripts: {
        dev: 'npx --yes wrangler dev',
        deploy: 'npx --yes wrangler deploy',
      },
    },
    null,
    2,
  );

  const indexHtml = `<!doctype html>
<html lang="es" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>Cifras y Letras TV</title>
    <meta name="theme-color" content="#070D19" />
    <link rel="icon" href="./icon.ico" sizes="any" />
    <link rel="icon" type="image/svg+xml" href="./icon.svg" />
    <link rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png" />
    <link rel="manifest" href="./manifest.webmanifest" />
    <link rel="stylesheet" crossorigin href="./assets/app.css" />
    <script type="module" crossorigin src="./assets/app.js"><\/script>
  </head>
  <body class="bg-[#070D19] text-slate-100 antialiased">
    <div id="root"></div>
  </body>
</html>
`;

  const manifestJson = JSON.stringify(
    {
      id: './',
      name: 'Cifras y Letras TV',
      short_name: 'CifrasLetras',
      start_url: './',
      scope: './',
      display: 'standalone',
      background_color: '#070D19',
      theme_color: '#070D19',
      lang: 'es',
      icons: [
        { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      ],
    },
    null,
    2,
  );

  entries.push({ name: 'wrangler.toml', data: encoder.encode(wranglerToml) });
  entries.push({ name: 'cloudflare/worker.ts', data: encoder.encode(workerTs) });
  entries.push({ name: 'package.json', data: encoder.encode(pkgJson) });
  entries.push({ name: 'dist/index.html', data: encoder.encode(indexHtml) });
  entries.push({
    name: 'dist/manifest.webmanifest',
    data: encoder.encode(manifestJson),
  });
  entries.push({ name: 'dist/assets/app.js', data: jsBytes });
  entries.push({ name: 'dist/assets/app.css', data: cssBytes });

  for (const chunk of chunks) {
    entries.push({ name: `dist/assets/${chunk.name}`, data: chunk.data });
  }

  for (const [src, dest] of [
    [
      './assets/aistudio/cabecera.mp4',
      'dist/assets/aistudio/cabecera.mp4',
    ],
    [
      './assets/aistudio/Lsound_c7ca658e.mp3',
      'dist/assets/aistudio/Lsound_c7ca658e.mp3',
    ],
    [
      './assets/aistudio/Csound_66055636.mp3',
      'dist/assets/aistudio/Csound_66055636.mp3',
    ],
    [
      './assets/aistudio/button-gong_26dfc93d.mp3',
      'dist/assets/aistudio/button-gong_26dfc93d.mp3',
    ],
    [
      './assets/aistudio/infinite-loop_8ae8f147.mp3',
      'dist/assets/aistudio/infinite-loop_8ae8f147.mp3',
    ],
    ['./icon.ico', 'dist/icon.ico'],
    ['./icon.svg', 'dist/icon.svg'],
    ['./apple-touch-icon.png', 'dist/apple-touch-icon.png'],
    ['./pwa-192x192.png', 'dist/pwa-192x192.png'],
    ['./pwa-512x512.png', 'dist/pwa-512x512.png'],
    ['./pwa-maskable-512x512.png', 'dist/pwa-maskable-512x512.png'],
  ]) {
    const data = await fetchBinary(src);
    if (data) entries.push({ name: dest, data });
  }

  const zipBlob = buildZipBlob(entries);
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'cifras-y-letras-cloudflare-worker.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return { ok: true };
}

