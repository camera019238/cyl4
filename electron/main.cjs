const { app, BrowserWindow, shell } = require('electron');
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
};

let server = null;
let mainWindow = null;

function resolveGeminiApiKey() {
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) {
    return process.env.GEMINI_API_KEY.trim();
  }
  const candidates = [
    path.join(path.dirname(process.execPath), 'gemini.key'),
    path.join(path.dirname(process.execPath), '.env'),
    path.join(app.getPath('userData'), 'gemini.key'),
    path.join(app.getPath('userData'), '.env'),
  ];
  for (const file of candidates) {
    try {
      if (!fs.existsSync(file)) continue;
      const content = fs.readFileSync(file, 'utf8').trim();
      if (!content) continue;
      if (file.endsWith('.env')) {
        for (const rawLine of content.split(/\r?\n/)) {
          const line = rawLine.trim();
          if (line.startsWith('GEMINI_API_KEY=')) {
            const val = line.slice('GEMINI_API_KEY='.length).trim().replace(/^['"]|['"]$/g, '');
            if (val && val !== 'MY_GEMINI_API_KEY') return val;
          }
        }
      } else {
        return content.replace(/^['"]|['"]$/g, '');
      }
    } catch {
      // Ignore unreadable key candidate
    }
  }
  return '';
}

function normalizeSpanishWord(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[ÁÀÄÂ]/g, 'A')
    .replace(/[ÉÈËÊ]/g, 'E')
    .replace(/[ÍÌÏÎ]/g, 'I')
    .replace(/[ÓÒÖÔ]/g, 'O')
    .replace(/[ÚÙÜÛ]/g, 'U');
}

function canFormFromRack(word, rack) {
  const pool = new Map();
  for (const ch of rack) {
    const norm = normalizeSpanishWord(ch);
    pool.set(norm, (pool.get(norm) || 0) + 1);
  }
  for (const ch of word) {
    const rem = pool.get(ch) || 0;
    if (rem <= 0) return false;
    pool.set(ch, rem - 1);
  }
  return true;
}

function sanitizeRackSuggestions(rawList, rack) {
  if (!Array.isArray(rawList) || rack.length === 0) return [];
  const seen = new Set();
  const out = [];
  for (const item of rawList) {
    if (!item || typeof item.word !== 'string') continue;
    const norm = normalizeSpanishWord(item.word).replace(/[^A-ZÑ]/g, '');
    if (norm.length < 2 || norm.length > rack.length || seen.has(norm) || !canFormFromRack(norm, rack)) {
      continue;
    }
    seen.add(norm);
    out.push({
      word: norm,
      length: norm.length,
      detail: typeof item.detail === 'string' && item.detail.trim() ? item.detail.trim() : 'palabra española verificada',
      category: 'base',
    });
  }
  return out.sort((a, b) => b.length - a.length || a.word.localeCompare(b.word, 'es'));
}

function pickCpuFromSuggestions(matches, difficulty) {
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

const GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
let activeModelIndex = 0;
let fallbackCooldownUntil = 0;
const FALLBACK_COOLDOWN_MS = 5 * 60 * 1000;

function getPreferredModelOrder() {
  if (activeModelIndex !== 0 && Date.now() >= fallbackCooldownUntil) {
    activeModelIndex = 0;
  }
  const primary = GEMINI_MODELS[activeModelIndex];
  const rest = GEMINI_MODELS.filter((_, idx) => idx !== activeModelIndex);
  return [primary, ...rest];
}

function isTokenLimitError(status, message) {
  if (status === 429) return true;
  return /token|max_tokens|resource_exhausted|quota|rate.?limit|limit|exceeded|too.?large|context|tpm|tpd|rpm|429/i.test(
    String(message || ''),
  );
}

function callSingleGeminiModel(apiKey, model, systemText, userText, responseSchema) {
  return new Promise((resolve, reject) => {
    const thinkingLevel = model === 'gemini-3.1-flash-lite' ? 'MINIMAL' : 'LOW';
    const payload = JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents: [{ role: 'user', parts: [{ text: userText }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema,
        thinkingConfig: { thinkingLevel },
      },
    });

    const req = https.request(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': Buffer.byteLength(payload),
          'x-goog-api-key': apiKey,
          'User-Agent': 'aistudio-build',
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          const status = res.statusCode || 0;
          if (status < 200 || status >= 300) {
            const err = new Error(`Gemini HTTP ${status}${raw ? `: ${raw.slice(0, 140)}` : ''}`);
            err.httpStatus = status;
            err.rawBody = raw;
            return reject(err);
          }
          try {
            const data = JSON.parse(raw);
            const finishReason = data.candidates?.[0]?.finishReason;
            const txt = (data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '').trim();
            if (finishReason === 'MAX_TOKENS') {
              const err = new Error('TOKEN_LIMIT_EXCEEDED: MAX_TOKENS');
              err.isTokenLimit = true;
              return reject(err);
            }
            if (!txt) return reject(new Error('Gemini devolvió una respuesta vacía.'));
            try {
              resolve(JSON.parse(txt));
            } catch (parseErr) {
              parseErr.isParseTruncated = true;
              reject(parseErr);
            }
          } catch (err) {
            reject(err);
          }
        });
      },
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function callGeminiJson(apiKey, systemText, userText, responseSchema) {
  const modelOrder = getPreferredModelOrder();
  let lastErr = null;
  for (let i = 0; i < modelOrder.length; i++) {
    const model = modelOrder[i];
    try {
      return await callSingleGeminiModel(apiKey, model, systemText, userText, responseSchema);
    } catch (err) {
      lastErr = err;
      const shouldSwitch =
        i + 1 < modelOrder.length &&
        (err.isTokenLimit ||
          err.isParseTruncated ||
          isTokenLimitError(err.httpStatus || 0, err.rawBody || err.message));
      if (shouldSwitch) {
        const nextIdx = GEMINI_MODELS.indexOf(modelOrder[i + 1]);
        if (nextIdx >= 0) {
          activeModelIndex = nextIdx;
          fallbackCooldownUntil = Date.now() + FALLBACK_COOLDOWN_MS;
        }
        continue;
      }
      throw err;
    }
  }
  throw lastErr || new Error('Error al consultar Gemini.');
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });
}

async function handleApi(req, res, pathname) {
  if (!pathname.startsWith('/api/')) return false;

  if (pathname === '/api/health') {
    sendJson(res, 200, {
      ok: true,
      app: 'Cifras y Letras TV',
      runtime: 'electron-desktop',
      geminiConfigured: Boolean(resolveGeminiApiKey()),
      timestamp: new Date().toISOString(),
    });
    return true;
  }

  if (pathname === '/api/daily-challenge') {
    const dateKey = new Date().toISOString().slice(0, 10);
    sendJson(res, 200, {
      ok: true,
      dateKey,
      cifrasSeed: `cifras_${dateKey}`,
      letrasSeed: `letras_${dateKey}`,
    });
    return true;
  }

  const body = await readJsonBody(req);
  const apiKey = resolveGeminiApiKey();

  if (pathname === '/api/verify-word' && req.method === 'POST') {
    if (typeof body.word !== 'string') {
      sendJson(res, 400, { error: 'Debes enviar una palabra de texto.' });
      return true;
    }
    const rack = Array.isArray(body.rackLetters)
      ? body.rackLetters
          .filter((s) => typeof s === 'string')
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
      sendJson(res, 200, {
        ok: true,
        word: normalized,
        valid: false,
        reason: 'La palabra debe contener al menos 2 letras españolas válidas.',
      });
      return true;
    }
    if (rack.length > 0 && !canFormFromRack(normalized, rack)) {
      sendJson(res, 200, {
        ok: true,
        word: normalized,
        valid: false,
        reason: 'La palabra usa letras que no estaban disponibles en el atril.',
      });
      return true;
    }
    if (!apiKey) {
      sendJson(res, 503, { error: 'Falta GEMINI_API_KEY en el entorno o archivo gemini.key.' });
      return true;
    }

    try {
      const prompt = wantRackWords
        ? `1) Verifica si la palabra española "${normalized}" es válida según las reglas oficiales de Cifras y Letras España.\n2) Sugiere hasta 12 palabras españolas válidas formables con [${rack.join(', ')}].`
        : `Verifica si la palabra española "${normalized}" es válida en Cifras y Letras España.`;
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
      sendJson(res, 200, {
        ok: true,
        word: normalized,
        valid: Boolean(parsed.valid),
        reason: typeof parsed.reason === 'string' && parsed.reason.trim() ? parsed.reason.trim() : 'Verificación completada.',
        bestWords,
        cpuPlay: bestWords ? pickCpuFromSuggestions(bestWords, cpuDifficulty) : undefined,
      });
    } catch (err) {
      sendJson(res, 502, { error: err instanceof Error ? err.message : 'Error consultando Gemini.' });
    }
    return true;
  }

  if (pathname === '/api/solve-rack' && req.method === 'POST') {
    const rack = Array.isArray(body.rackLetters)
      ? body.rackLetters
          .filter((s) => typeof s === 'string')
          .map((s) => normalizeSpanishWord(s))
          .filter((s) => /^[A-ZÑ]$/.test(s))
      : [];
    if (rack.length < 2 || rack.length > 10) {
      sendJson(res, 400, { error: 'Debes enviar un atril de entre 2 y 10 letras válidas.' });
      return true;
    }
    if (!apiKey) {
      sendJson(res, 503, { error: 'Falta GEMINI_API_KEY en el entorno o archivo gemini.key.' });
      return true;
    }
    const cpuDifficulty =
      body.cpuDifficulty === 'aprendiz' ||
      body.cpuDifficulty === 'concursante' ||
      body.cpuDifficulty === 'maestro'
        ? body.cpuDifficulty
        : undefined;
    try {
      const parsed = await callGeminiJson(
        apiKey,
        'Eres el juez experto de Cifras y Letras España. Devuelve únicamente JSON con palabras españolas reales formables con el atril.',
        `Dado este atril de ${rack.length} fichas: [${rack.join(', ')}], encuentra hasta 16 palabras españolas reales y válidas en la RAE.`,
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
      sendJson(res, 200, {
        ok: true,
        bestWords,
        cpuPlay: pickCpuFromSuggestions(bestWords, cpuDifficulty),
      });
    } catch (err) {
      sendJson(res, 502, { error: err instanceof Error ? err.message : 'Error consultando Gemini.' });
    }
    return true;
  }

  sendJson(res, 404, { error: 'Ruta API no encontrada.' });
  return true;
}

function startStaticServer(distDir) {
  return new Promise((resolve, reject) => {
    const httpServer = http.createServer((req, res) => {
      const reqUrl = (req.url || '/').split('?')[0];
      if (reqUrl.startsWith('/api/')) {
        void handleApi(req, res, reqUrl);
        return;
      }

      let relPath = decodeURIComponent(reqUrl);
      if (relPath === '/' || relPath === '') {
        relPath = '/index.html';
      }
      const safePath = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
      let target = path.join(distDir, safePath);

      if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        target = path.join(distDir, 'index.html');
      }

      const ext = path.extname(target).toLowerCase();
      const mime = MIME_TYPES[ext] || 'application/octet-stream';
      const stat = fs.statSync(target);
      const range = req.headers.range;

      if (range && range.startsWith('bytes=') && stat.size > 0) {
        const parts = range.slice('bytes='.length).split('-');
        const start = parts[0] ? Number.parseInt(parts[0], 10) : 0;
        const end = parts[1] ? Math.min(stat.size - 1, Number.parseInt(parts[1], 10)) : stat.size - 1;
        if (!Number.isNaN(start) && !Number.isNaN(end) && start >= 0 && start <= end && start < stat.size) {
          res.writeHead(206, {
            'Content-Type': mime,
            'Accept-Ranges': 'bytes',
            'Content-Range': `bytes ${start}-${end}/${stat.size}`,
            'Content-Length': end - start + 1,
            'Cache-Control': ext === '.mp4' || ext === '.mp3' ? 'public, max-age=3600' : 'no-cache',
          });
          fs.createReadStream(target, { start, end }).pipe(res);
          return;
        }
      }

      res.writeHead(200, {
        'Content-Type': mime,
        'Accept-Ranges': 'bytes',
        'Content-Length': stat.size,
        'Cache-Control': ext === '.mp4' || ext === '.mp3' ? 'public, max-age=3600' : 'no-cache',
      });
      fs.createReadStream(target).pipe(res);
    });

    httpServer.on('error', reject);
    httpServer.listen(0, '127.0.0.1', () => {
      const addr = httpServer.address();
      resolve({ server: httpServer, port: addr.port });
    });
  });
}

async function createWindow() {
  const distDir = path.join(__dirname, '..', 'dist');
  const started = await startStaticServer(distDir);
  server = started.server;

  const iconPath = path.join(distDir, 'icon.ico');
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 840,
    minWidth: 920,
    minHeight: 660,
    title: 'Cifras y Letras TV',
    backgroundColor: '#070D19',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(`http://127.0.0.1:${started.port}`)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  await mainWindow.loadURL(`http://127.0.0.1:${started.port}/`);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow().catch((err) => {
      console.error('Error starting Electron window:', err);
      app.quit();
    });
  });

  app.on('window-all-closed', () => {
    if (server) {
      server.close();
      server = null;
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
