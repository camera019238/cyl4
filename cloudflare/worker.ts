export interface CloudflareAssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  ASSETS: CloudflareAssetsBinding;
  GEMINI_API_KEY?: string;
}

type CpuDifficulty = 'aprendiz' | 'concursante' | 'maestro';

interface RackWordMatch {
  word: string;
  length: number;
  detail: string;
  category: 'base';
}

function getUtcDateKey(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

function sanitizeRackSuggestions(
  rawList: unknown,
  rack: string[],
): RackWordMatch[] {
  if (!Array.isArray(rawList) || rack.length === 0) return [];
  const seen = new Set<string>();
  const out: RackWordMatch[] = [];

  for (const item of rawList) {
    const rec = item as { word?: unknown; detail?: unknown };
    if (typeof rec?.word !== 'string') continue;
    const norm = normalizeSpanishWord(rec.word).replace(/[^A-ZÑ]/g, '');
    if (
      norm.length < 2 ||
      norm.length > rack.length ||
      seen.has(norm) ||
      !canFormFromRack(norm, rack)
    ) {
      continue;
    }
    seen.add(norm);
    out.push({
      word: norm,
      length: norm.length,
      detail:
        typeof rec.detail === 'string' && rec.detail.trim()
          ? rec.detail.trim()
          : 'palabra española verificada',
      category: 'base',
    });
  }

  return out.sort(
    (a, b) => b.length - a.length || a.word.localeCompare(b.word, 'es'),
  );
}

function pickCpuFromSuggestions(
  matches: RackWordMatch[],
  difficulty?: CpuDifficulty,
) {
  if (!difficulty) return undefined;
  if (matches.length === 0) {
    return { word: '-', points: 0, detail: 'Sin palabra válida' };
  }
  if (difficulty === 'maestro') {
    const best = matches[0];
    return { word: best.word, points: best.length, detail: best.detail };
  }
  if (difficulty === 'concursante') {
    const targetLen = Math.max(
      4,
      matches[0].length - (Math.random() < 0.6 ? 1 : 2),
    );
    const pool = matches.filter(
      (m) => m.length >= targetLen - 1 && m.length <= targetLen + 1,
    );
    const pick =
      pool.length > 0
        ? pool[Math.floor(Math.random() * pool.length)]
        : matches[Math.min(matches.length - 1, 2)];
    return { word: pick.word, points: pick.length, detail: pick.detail };
  }
  const mid = matches.filter((m) => m.length >= 3 && m.length <= 6);
  const pick =
    mid.length > 0
      ? mid[Math.floor(Math.random() * mid.length)]
      : matches[matches.length - 1];
  return { word: pick.word, points: pick.length, detail: pick.detail };
}

const GEMINI_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
] as const;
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

function shouldFallbackToNextModel(status: number, message: string): boolean {
  if (status === 429 || status === 404) return true;
  return /token|max_tokens|resource_exhausted|quota|rate.?limit|limit|exceeded|too.?large|context|tpm|tpd|rpm|429|not.?found|unsupported|not.?supported|unknown.?model/i.test(
    message,
  );
}

async function callGeminiJson(
  apiKey: string,
  systemText: string,
  userText: string,
  responseSchema: unknown,
): Promise<Record<string, unknown>> {
  const modelOrder = getPreferredModelOrder();
  let lastErr: Error | null = null;

  for (let i = 0; i < modelOrder.length; i++) {
    const model = modelOrder[i];
    const generationConfig: Record<string, unknown> = {
      responseMimeType: 'application/json',
      responseSchema,
    };
    if (model !== 'gemini-2.5-flash') {
      generationConfig.thinkingConfig = {
        thinkingLevel: model === 'gemini-3.1-flash-lite' ? 'MINIMAL' : 'LOW',
      };
    }

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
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
          generationConfig,
        }),
      },
    );

    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      const err = new Error(
        `Gemini HTTP ${resp.status}${txt ? `: ${txt.slice(0, 140)}` : ''}`,
      );
      lastErr = err;
      if (i + 1 < modelOrder.length && shouldFallbackToNextModel(resp.status, txt)) {
        const nextIdx = GEMINI_MODELS.indexOf(
          modelOrder[i + 1] as (typeof GEMINI_MODELS)[number],
        );
        if (nextIdx >= 0) {
          activeModelIndex = nextIdx;
          fallbackCooldownUntil = Date.now() + FALLBACK_COOLDOWN_MS;
        }
        continue;
      }
      throw err;
    }

    const data = (await resp.json()) as {
      candidates?: Array<{
        finishReason?: string;
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const finishReason = data.candidates?.[0]?.finishReason;
    const rawText = (
      data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ??
      ''
    ).trim();

    if (finishReason === 'MAX_TOKENS') {
      const err = new Error('TOKEN_LIMIT_EXCEEDED: MAX_TOKENS');
      lastErr = err;
      if (i + 1 < modelOrder.length) {
        const nextIdx = GEMINI_MODELS.indexOf(
          modelOrder[i + 1] as (typeof GEMINI_MODELS)[number],
        );
        if (nextIdx >= 0) {
          activeModelIndex = nextIdx;
          fallbackCooldownUntil = Date.now() + FALLBACK_COOLDOWN_MS;
        }
        continue;
      }
      throw err;
    }
    if (!rawText) {
      throw new Error('Gemini devolvió una respuesta vacía.');
    }

    try {
      return JSON.parse(rawText) as Record<string, unknown>;
    } catch (parseErr) {
      lastErr =
        parseErr instanceof Error
          ? parseErr
          : new Error('JSON inválido desde Gemini.');
      if (i + 1 < modelOrder.length) {
        const nextIdx = GEMINI_MODELS.indexOf(
          modelOrder[i + 1] as (typeof GEMINI_MODELS)[number],
        );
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
      return Response.json(
        {
          ok: true,
          app: 'Cifras y Letras TV',
          runtime: 'cloudflare-workers',
          geminiConfigured: Boolean(env.GEMINI_API_KEY?.trim()),
          timestamp: new Date().toISOString(),
        },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    if (url.pathname === '/api/auth/register' && request.method === 'POST') {
      try {
        const body = (await request.json().catch(() => ({}))) as {
          displayName?: unknown;
          email?: unknown;
          password?: unknown;
        };
        const displayName =
          typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 40) : '';
        const email =
          typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
        const password = typeof body.password === 'string' ? body.password : '';
        if (displayName.length < 2) {
          return Response.json({ error: 'Escribe un nombre de al menos 2 caracteres.' }, { status: 400 });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return Response.json({ error: 'Introduce un correo electrónico válido.' }, { status: 400 });
        }
        if (password.length < 6) {
          return Response.json({ error: 'La contraseña debe tener al menos 6 caracteres.' }, { status: 400 });
        }
        const uid = `usr_cf_${crypto.randomUUID().slice(0, 10)}`;
        const profile = {
          uid,
          displayName,
          email,
          provider: 'email' as const,
          avatarColor: 'cyan' as const,
          totalPoints: 0,
          roundsPlayed: 0,
          gamesPlayed: 0,
          exactCifrasCount: 0,
          longestWord: '',
          multiplayerWins: 0,
        };
        return Response.json(
          { ok: true, token: `cf_tok::${uid}::${Date.now()}`, profile },
          { status: 201, headers: { 'Cache-Control': 'no-store' } },
        );
      } catch (err) {
        return Response.json(
          { error: err instanceof Error ? err.message : 'Error interno.' },
          { status: 500 },
        );
      }
    }

    if (url.pathname === '/api/auth/login' && request.method === 'POST') {
      try {
        const body = (await request.json().catch(() => ({}))) as {
          email?: unknown;
          password?: unknown;
        };
        const email =
          typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
        const fallbackName = email.split('@')[0] || 'Concursante';
        const uid = `usr_cf_${email.replace(/[^a-z0-9]/g, '_').slice(0, 16)}`;
        return Response.json(
          {
            ok: true,
            token: `cf_tok::${uid}::${Date.now()}`,
            profile: {
              uid,
              displayName: fallbackName.charAt(0).toUpperCase() + fallbackName.slice(1),
              email,
              provider: 'email' as const,
              avatarColor: 'cyan' as const,
              totalPoints: 0,
              roundsPlayed: 0,
              gamesPlayed: 0,
              exactCifrasCount: 0,
              longestWord: '',
              multiplayerWins: 0,
            },
          },
          { headers: { 'Cache-Control': 'no-store' } },
        );
      } catch {
        return Response.json({ error: 'Error al iniciar sesión.' }, { status: 500 });
      }
    }

    if (url.pathname === '/api/auth/quick' && request.method === 'POST') {
      try {
        const body = (await request.json().catch(() => ({}))) as {
          displayName?: unknown;
          avatarColor?: unknown;
        };
        const displayName =
          typeof body.displayName === 'string' && body.displayName.trim()
            ? body.displayName.trim().slice(0, 32)
            : 'Invitado';
        const uid = `usr_qck_${crypto.randomUUID().slice(0, 10)}`;
        return Response.json(
          {
            ok: true,
            token: `cf_tok::${uid}::${Date.now()}`,
            profile: {
              uid,
              displayName,
              email: `${displayName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'invitado'}@invitado.local`,
              provider: 'quick' as const,
              avatarColor: (typeof body.avatarColor === 'string' ? body.avatarColor : 'cyan') as any,
              totalPoints: 0,
              roundsPlayed: 0,
              gamesPlayed: 0,
              exactCifrasCount: 0,
              longestWord: '',
              multiplayerWins: 0,
            },
          },
          { headers: { 'Cache-Control': 'no-store' } },
        );
      } catch {
        return Response.json({ error: 'Error de acceso rápido.' }, { status: 500 });
      }
    }

    if (url.pathname === '/api/auth/google' && request.method === 'POST') {
      try {
        const body = (await request.json().catch(() => ({}))) as {
          idToken?: unknown;
          accessToken?: unknown;
        };
        const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
        const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
        if (!idToken && !accessToken) {
          return Response.json({ error: 'Token de Google o Firebase requerido.' }, { status: 400 });
        }
        let verifiedUid = '';
        let verifiedEmail = '';
        let verifiedName = '';
        let verifiedPhoto = '';

        if (accessToken) {
          const peopleRes = await fetch(
            'https://people.googleapis.com/v1/people/me?personFields=names,photos,emailAddresses',
            { headers: { Authorization: `Bearer ${accessToken}` } },
          );
          if (peopleRes.ok) {
            const pData = (await peopleRes.json()) as {
              resourceName?: string;
              names?: Array<{ displayName?: string }>;
              photos?: Array<{ url?: string }>;
              emailAddresses?: Array<{ value?: string }>;
            };
            if (pData.names?.[0]?.displayName) verifiedName = pData.names[0].displayName.trim();
            if (pData.photos?.[0]?.url) verifiedPhoto = pData.photos[0].url.trim();
            if (pData.emailAddresses?.[0]?.value) verifiedEmail = pData.emailAddresses[0].value.trim().toLowerCase();
            if (pData.resourceName) {
              const rawSub = pData.resourceName.replace(/^people\//, '');
              if (rawSub) verifiedUid = `ggl_${rawSub}`;
            }
          }
        }

        if (!verifiedUid && idToken) {
          const segments = idToken.split('.');
          if (segments.length === 3) {
            try {
              const b64 = segments[1].replace(/-/g, '+').replace(/_/g, '/');
              const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
              const payload = JSON.parse(atob(padded)) as {
                user_id?: string;
                sub?: string;
                email?: string;
                name?: string;
                picture?: string;
              };
              const sub = payload.user_id || payload.sub;
              if (sub && typeof sub === 'string') {
                verifiedUid = `ggl_${sub}`;
                verifiedEmail = (payload.email ?? verifiedEmail).trim().toLowerCase();
                verifiedName = (payload.name ?? verifiedName).trim();
                verifiedPhoto = (payload.picture ?? verifiedPhoto).trim();
              }
            } catch {
              // Ignore malformed token
            }
          }
        }

        if (!verifiedUid) {
          return Response.json({ error: 'No se pudo validar la sesión de Google.' }, { status: 401 });
        }

        const displayName = verifiedName || (verifiedEmail ? verifiedEmail.split('@')[0] : '') || 'Concursante';
        return Response.json(
          {
            ok: true,
            token: `cf_tok::${verifiedUid}::${Date.now()}`,
            profile: {
              uid: verifiedUid,
              displayName: displayName.slice(0, 40),
              email: verifiedEmail.slice(0, 160),
              photoURL: verifiedPhoto || undefined,
              provider: 'google' as const,
              avatarColor: 'cyan' as const,
              totalPoints: 0,
              roundsPlayed: 0,
              gamesPlayed: 0,
              exactCifrasCount: 0,
              longestWord: '',
              multiplayerWins: 0,
            },
          },
          { headers: { 'Cache-Control': 'no-store' } },
        );
      } catch (err) {
        return Response.json(
          { error: err instanceof Error ? err.message : 'Error validando Google.' },
          { status: 500 },
        );
      }
    }

    if (url.pathname === '/api/auth/profile' && request.method === 'PATCH') {
      const authHeader = request.headers.get('Authorization') ?? '';
      const token = authHeader.replace(/^Bearer\s+/i, '').trim();
      if (!token) {
        return Response.json({ error: 'Sesión no autorizada.' }, { status: 401 });
      }
      const hdrUid = request.headers.get('X-User-Uid')?.trim() ?? '';
      const uid =
        /^[a-zA-Z0-9_-]{3,80}$/.test(hdrUid)
          ? hdrUid
          : token.startsWith('cf_tok::') && token.split('::')[1]
            ? token.split('::')[1]
            : 'usr_cf_active';
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      return Response.json(
        {
          ok: true,
          profile: {
            uid,
            displayName: typeof body.displayName === 'string' ? body.displayName.slice(0, 40) : 'Concursante',
            email: '',
            provider: uid.startsWith('ggl_') ? 'google' : uid.startsWith('usr_qck_') ? 'quick' : 'email',
            avatarColor: typeof body.avatarColor === 'string' ? body.avatarColor : 'cyan',
            totalPoints: typeof body.totalPoints === 'number' ? Math.max(0, Math.round(body.totalPoints)) : 0,
            roundsPlayed: typeof body.roundsPlayed === 'number' ? Math.max(0, Math.round(body.roundsPlayed)) : 0,
            gamesPlayed: typeof body.gamesPlayed === 'number' ? Math.max(0, Math.round(body.gamesPlayed)) : 0,
            exactCifrasCount: typeof body.exactCifrasCount === 'number' ? Math.max(0, Math.round(body.exactCifrasCount)) : 0,
            longestWord: typeof body.longestWord === 'string' ? normalizeSpanishWord(body.longestWord).replace(/[^A-ZÑ]/g, '').slice(0, 24) : '',
            multiplayerWins: body.incrementMultiplayerWin === true ? 1 : 0,
          },
        },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const hdrUid = request.headers.get('X-User-Uid')?.trim() ?? '';
    const bearerTok = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    const resolvedUid =
      /^[a-zA-Z0-9_-]{3,80}$/.test(hdrUid)
        ? hdrUid
        : bearerTok.startsWith('cf_tok::') && bearerTok.split('::')[1]
          ? bearerTok.split('::')[1]
          : `usr_cf_${crypto.randomUUID().slice(0, 8)}`;

    if (url.pathname === '/api/multiplayer/rooms' && request.method === 'GET') {
      return Response.json(
        { rooms: [], serverNowMs: Date.now() },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    if (url.pathname === '/api/multiplayer/rooms' && request.method === 'POST') {
      try {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const hostName =
          typeof body.hostName === 'string' && body.hostName.trim()
            ? body.hostName.trim()
            : 'Anfitrión';
        const title =
          typeof body.title === 'string' && body.title.trim()
            ? body.title.trim()
            : `Plató de ${hostName}`;
        const pin = String(Math.floor(100000 + Math.random() * 900000));
        const uid = resolvedUid;
        const formatMode =
          body.formatMode === 'cifras' || body.formatMode === 'letras'
            ? body.formatMode
            : 'alterno';
        const now = Date.now();
        const room = {
          roomPin: pin,
          hostUid: uid,
          hostName,
          title,
          status: 'lobby',
          totalRounds: typeof body.totalRounds === 'number' ? body.totalRounds : 6,
          roundIndex: 0,
          roundPhase: formatMode === 'letras' ? 'letras' : 'cifras',
          cifrasSeconds: typeof body.cifrasSeconds === 'number' ? body.cifrasSeconds : 40,
          letrasSeconds: typeof body.letrasSeconds === 'number' ? body.letrasSeconds : 30,
          roundStartedAtMs: 0,
          roundEndsAtMs: 0,
          target: 0,
          numbers: [],
          letters: [],
          bestPossible: '',
          isPublic: body.isPublic !== false,
          formatMode,
          teamMode: body.teamMode === true,
          speedBonusEnabled: body.speedBonusEnabled !== false,
          doubleFinalRound: body.doubleFinalRound === true,
          extensionsUsed: 0,
          chat: [],
          reactions: [],
          roundHistory: [],
        };
        const player = {
          uid,
          roomPin: pin,
          hostUid: uid,
          displayName: hostName,
          avatarColor: (body.avatarColor as any) || 'cyan',
          score: 0,
          lastRoundPoints: 0,
          lastRoundAnswer: '',
          lastRoundDetail: '',
          lastSubmittedRound: -1,
          streak: 0,
          ready: true,
          team: 'A',
          lastSeenAtMs: now,
          exactCount: 0,
          bestWord: '',
        };
        return Response.json(
          {
            ok: true,
            serverNowMs: now,
            roomPin: pin,
            room,
            players: [player],
            mySubmission: null,
            hostSubmissions: [],
            answeredUids: [],
          },
          { status: 201, headers: { 'Cache-Control': 'no-store' } },
        );
      } catch {
        return Response.json({ error: 'Error al crear sala.' }, { status: 500 });
      }
    }

    if (url.pathname.startsWith('/api/multiplayer/rooms/')) {
      const match = url.pathname.match(/^\/api\/multiplayer\/rooms\/([0-9]{6})(\/.*)?$/);
      if (match) {
        const pin = match[1];
        const sub = match[2] || '';
        const uid = resolvedUid;
        const now = Date.now();
        if (sub === '/join' && request.method === 'POST') {
          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          return Response.json({
            serverNowMs: now,
            room: {
              roomPin: pin,
              hostUid: 'host',
              hostName: 'Anfitrión',
              title: `Sala ${pin}`,
              status: 'lobby',
              totalRounds: 6,
              roundIndex: 0,
              roundPhase: 'cifras',
              cifrasSeconds: 40,
              letrasSeconds: 30,
              roundStartedAtMs: 0,
              roundEndsAtMs: 0,
              target: 0,
              numbers: [],
              letters: [],
              bestPossible: '',
              isPublic: true,
              formatMode: 'alterno',
              teamMode: false,
              speedBonusEnabled: true,
              doubleFinalRound: false,
              extensionsUsed: 0,
              chat: [],
              reactions: [],
              roundHistory: [],
            },
            players: [
              {
                uid,
                roomPin: pin,
                hostUid: 'host',
                displayName:
                  typeof body.displayName === 'string'
                    ? body.displayName
                    : 'Concursante',
                avatarColor: (body.avatarColor as any) || 'amber',
                score: 0,
                lastRoundPoints: 0,
                lastRoundAnswer: '',
                lastRoundDetail: '',
                lastSubmittedRound: -1,
                streak: 0,
                ready: false,
                team: 'B',
                lastSeenAtMs: now,
                exactCount: 0,
                bestWord: '',
              },
            ],
            mySubmission: null,
            hostSubmissions: [],
            answeredUids: [],
          });
        }
        if (sub === '/state' || sub === '') {
          return Response.json({
            serverNowMs: now,
            room: {
              roomPin: pin,
              hostUid: 'host',
              hostName: 'Anfitrión',
              title: `Sala ${pin}`,
              status: 'lobby',
              totalRounds: 6,
              roundIndex: 0,
              roundPhase: 'cifras',
              cifrasSeconds: 40,
              letrasSeconds: 30,
              roundStartedAtMs: 0,
              roundEndsAtMs: 0,
              target: 0,
              numbers: [],
              letters: [],
              bestPossible: '',
              isPublic: true,
              formatMode: 'alterno',
              teamMode: false,
              speedBonusEnabled: true,
              doubleFinalRound: false,
              extensionsUsed: 0,
              chat: [],
              reactions: [],
              roundHistory: [],
            },
            players: [],
            mySubmission: null,
            hostSubmissions: [],
            answeredUids: [],
          });
        }
        if (sub === '/stream') {
          return new Response('event: state\ndata: {}\n\n', {
            headers: {
              'Content-Type': 'text/event-stream; charset=utf-8',
              'Cache-Control': 'no-cache',
              'X-Accel-Buffering': 'no',
            },
          });
        }
        if (
          sub === '/ready' ||
          sub === '/chat' ||
          sub === '/reaction' ||
          sub === '/timer' ||
          sub === '/rematch' ||
          /^\/players\/[^/]+$/.test(sub)
        ) {
          return Response.json({ ok: true, serverNowMs: now });
        }
        return Response.json({ ok: true });
      }
    }

    if (url.pathname === '/api/llave-word' && request.method === 'POST') {
      try {
        const body = (await request.json().catch(() => ({}))) as {
          excludeWords?: unknown;
        };
        const excludeWords = Array.isArray(body.excludeWords)
          ? body.excludeWords
              .filter((item): item is string => typeof item === 'string')
              .map((w) => normalizeSpanishWord(w).replace(/[^A-ZÑ]/g, ''))
              .filter(Boolean)
              .slice(0, 20)
          : [];
        const apiKey = env.GEMINI_API_KEY?.trim();
        if (!apiKey) {
          return Response.json(
            {
              error:
                'Falta GEMINI_API_KEY en el Worker de Cloudflare (wrangler secret put GEMINI_API_KEY).',
            },
            { status: 503 },
          );
        }
        const excludedStr =
          excludeWords.length > 0
            ? ` Evita repetir estas palabras: [${excludeWords.slice(0, 12).join(', ')}].`
            : '';
        const parsed = await callGeminiJson(
          apiKey,
          'Eres el director de pruebas de "La Llave" en Cifras y Letras España. Devuelve únicamente JSON con { "word": string, "definition": string }. "word" debe ser una sola palabra española real de 6 a 9 letras en mayúsculas (solo A-Z y Ñ, sin tildes). "definition" debe ser una definición breve en español (6-14 palabras) sin incluir la propia palabra.',
          `Propón UNA palabra española clásica de concurso (entre 6 y 9 letras, sustantivo común, adjetivo o verbo en infinitivo RAE) con su definición breve sin revelar la palabra.${excludedStr}`,
          {
            type: 'OBJECT',
            properties: {
              word: { type: 'STRING' },
              definition: { type: 'STRING' },
            },
            required: ['word', 'definition'],
          },
        );
        const normalized =
          typeof parsed.word === 'string'
            ? normalizeSpanishWord(parsed.word).replace(/[^A-ZÑ]/g, '')
            : '';
        if (normalized.length < 5 || normalized.length > 10) {
          return Response.json(
            { error: 'La API devolvió una palabra con longitud no válida.' },
            { status: 502 },
          );
        }
        let definition =
          typeof parsed.definition === 'string' && parsed.definition.trim()
            ? parsed.definition.trim()
            : 'Palabra española recogida en el diccionario oficial.';
        const escapedWord = normalized.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        definition = definition
          .replace(new RegExp(escapedWord, 'gi'), '_____')
          .slice(0, 140);
        return Response.json(
          {
            ok: true,
            word: normalized,
            length: normalized.length,
            definition,
          },
          { headers: { 'Cache-Control': 'no-store' } },
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error interno.';
        return Response.json({ error: msg }, { status: 502 });
      }
    }

    if (url.pathname === '/api/verify-word' && request.method === 'POST') {
      try {
        const body = (await request.json().catch(() => ({}))) as {
          word?: unknown;
          rackLetters?: unknown;
          includeSuggestions?: unknown;
          cpuDifficulty?: unknown;
        };
        if (typeof body.word !== 'string') {
          return Response.json(
            { error: 'Debes enviar una palabra de texto.' },
            { status: 400 },
          );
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
        if (
          normalized.length < 2 ||
          normalized.length > 20 ||
          !/^[A-ZÑ]+$/.test(normalized)
        ) {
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
            reason:
              'La palabra usa letras que no estaban disponibles en el atril.',
          });
        }
        const apiKey = env.GEMINI_API_KEY?.trim();
        if (!apiKey) {
          return Response.json(
            {
              error:
                'Falta GEMINI_API_KEY en el Worker de Cloudflare (wrangler secret put GEMINI_API_KEY).',
            },
            { status: 503 },
          );
        }

        const prompt = wantRackWords
          ? `1) Verifica si la palabra española "${normalized}" es válida según las reglas oficiales del concurso Cifras y Letras (España / RAE).\n2) Además, a partir únicamente de estas ${rack.length} fichas disponibles [${rack.join(', ')}] (cada ficha puede usarse como máximo una vez), sugiere hasta 12 palabras españolas válidas reales.`
          : `Verifica si la palabra española "${normalized}" es válida según las reglas oficiales del concurso Cifras y Letras (España / RAE).`;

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

        let lastErr: unknown = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const parsed = await callGeminiJson(
              apiKey,
              'Eres el juez lingüístico oficial de Cifras y Letras España. Responde únicamente en JSON validando si la palabra existe en el español estándar (DRAE/RAE). Tu explicación ("reason") debe ir en español natural y ser breve (máximo 14 palabras).',
              prompt,
              schema,
            );
            if (typeof parsed.valid !== 'boolean') {
              throw new Error('Formato de verificación inesperado.');
            }
            const bestWords = wantRackWords
              ? sanitizeRackSuggestions(parsed.suggestions, rack)
              : undefined;
            return Response.json(
              {
                ok: true,
                word: normalized,
                valid: parsed.valid,
                reason:
                  typeof parsed.reason === 'string' && parsed.reason.trim()
                    ? parsed.reason.trim()
                    : parsed.valid
                      ? 'Palabra válida reconocida.'
                      : 'Palabra no válida según las reglas del concurso.',
                bestWords,
                cpuPlay: bestWords
                  ? pickCpuFromSuggestions(bestWords, cpuDifficulty)
                  : undefined,
              },
              { headers: { 'Cache-Control': 'no-store' } },
            );
          } catch (err) {
            lastErr = err;
            if (attempt === 0) await new Promise((r) => setTimeout(r, 350));
          }
        }
        const errMessage =
          lastErr instanceof Error ? lastErr.message : 'Error al consultar Gemini.';
        return Response.json(
          { error: `No se pudo completar la verificación con Gemini: ${errMessage}` },
          { status: 502 },
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error interno.';
        return Response.json({ error: msg }, { status: 500 });
      }
    }

    if (url.pathname === '/api/solve-rack' && request.method === 'POST') {
      try {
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
          return Response.json(
            { error: 'Debes enviar un atril de entre 2 y 10 letras válidas.' },
            { status: 400 },
          );
        }
        const cpuDifficulty =
          body.cpuDifficulty === 'aprendiz' ||
          body.cpuDifficulty === 'concursante' ||
          body.cpuDifficulty === 'maestro'
            ? body.cpuDifficulty
            : undefined;
        const apiKey = env.GEMINI_API_KEY?.trim();
        if (!apiKey) {
          return Response.json(
            {
              error:
                'Falta GEMINI_API_KEY en el Worker de Cloudflare (wrangler secret put GEMINI_API_KEY).',
            },
            { status: 503 },
          );
        }
        const parsed = await callGeminiJson(
          apiKey,
          'Eres el juez experto de Cifras y Letras España. Devuelve únicamente un JSON con palabras españolas reales del diccionario oficial formables estrictamente con las letras del atril.',
          `Dado este atril de ${rack.length} fichas: [${rack.join(', ')}], encuentra hasta 16 palabras españolas reales y válidas en la RAE.`,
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
        return Response.json({ error: msg }, { status: 502 });
      }
    }

    if (url.pathname === '/api/daily-challenge') {
      const dateKey = getUtcDateKey();
      return Response.json(
        {
          ok: true,
          dateKey,
          cifrasSeed: `cifras_${dateKey}`,
          letrasSeed: `letras_${dateKey}`,
        },
        { headers: { 'Cache-Control': 'public, max-age=300' } },
      );
    }

    const assetResponse = await env.ASSETS.fetch(request);
    const headers = new Headers(assetResponse.headers);

    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');

    if (url.pathname === '/' || url.pathname === '/index.html') {
      headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    } else if (url.pathname === '/sw.js' || /^\/workbox-.*\.js$/.test(url.pathname)) {
      headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      headers.set('Content-Type', 'application/javascript; charset=utf-8');
    } else if (url.pathname === '/manifest.webmanifest') {
      headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      headers.set('Content-Type', 'application/manifest+json; charset=utf-8');
    } else if (url.pathname.startsWith('/assets/aistudio/') && url.pathname.endsWith('.mp4')) {
      headers.set('Content-Type', 'video/mp4');
      headers.set('Cache-Control', 'public, max-age=86400');
    } else if (url.pathname.startsWith('/assets/aistudio/') && url.pathname.endsWith('.mp3')) {
      headers.set('Content-Type', 'audio/mpeg');
      headers.set('Cache-Control', 'public, max-age=86400');
    }

    return new Response(assetResponse.body, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers,
    });
  },
};
