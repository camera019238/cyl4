import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import { createServer as createHttpServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

type CpuDifficulty = 'aprendiz' | 'concursante' | 'maestro';

interface RackWordMatch {
  word: string;
  length: number;
  detail: string;
  category: 'base' | 'plural' | 'flexion' | 'verbo' | 'derivada';
}

interface CpuLetrasPlay {
  word: string;
  points: number;
  detail: string;
}

const GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
type GeminiModelId = (typeof GEMINI_MODELS)[number];

let activeModelIndex = 0;
let fallbackCooldownUntil = 0;
const FALLBACK_COOLDOWN_MS = 5 * 60 * 1000;

function getPreferredModelOrder(): GeminiModelId[] {
  if (activeModelIndex !== 0 && Date.now() >= fallbackCooldownUntil) {
    activeModelIndex = 0;
  }
  const primary = GEMINI_MODELS[activeModelIndex];
  const rest = GEMINI_MODELS.filter((_, idx) => idx !== activeModelIndex);
  return [primary, ...rest];
}

function isTokenLimitError(err: unknown): boolean {
  if (!err) return false;
  const rec = err as { status?: unknown; code?: unknown; message?: unknown };
  const status =
    typeof rec.status === 'number'
      ? rec.status
      : typeof rec.code === 'number'
        ? rec.code
        : 0;
  const msg =
    err instanceof Error
      ? err.message
      : typeof rec.message === 'string'
        ? rec.message
        : String(err);
  if (status === 429) return true;
  return /token|max_tokens|resource_exhausted|quota|rate.?limit|limit|exceeded|too.?large|context|tpm|tpd|rpm|429/i.test(
    msg,
  );
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateJsonWithModelFallback(
  ai: GoogleGenAI,
  params: {
    contents: string;
    systemInstruction: string;
    responseSchema: Record<string, unknown>;
  },
): Promise<{ rawText: string; modelUsed: GeminiModelId }> {
  const modelOrder = getPreferredModelOrder();
  let lastErr: unknown = null;

  for (let i = 0; i < modelOrder.length; i++) {
    const model = modelOrder[i];
    const thinkingLevel =
      model === 'gemini-3.1-flash-lite'
        ? ThinkingLevel.MINIMAL
        : ThinkingLevel.LOW;

    try {
      const response = await ai.models.generateContent({
        model,
        contents: params.contents,
        config: {
          systemInstruction: params.systemInstruction,
          thinkingConfig: { thinkingLevel },
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
        },
      });

      const finishReason = response.candidates?.[0]?.finishReason;
      const rawText = (response.text ?? '').trim();

      if (finishReason === 'MAX_TOKENS') {
        throw new Error('TOKEN_LIMIT_EXCEEDED: MAX_TOKENS');
      }
      if (!rawText) {
        throw new Error('Gemini devolvió una respuesta vacía.');
      }

      // Validate JSON parses cleanly before committing; truncated JSON triggers token fallback
      JSON.parse(rawText);
      return { rawText, modelUsed: model };
    } catch (err) {
      lastErr = err;
      const hasNext = i + 1 < modelOrder.length;
      if (hasNext && isTokenLimitError(err)) {
        const nextModel = modelOrder[i + 1];
        const nextIdx = GEMINI_MODELS.indexOf(nextModel);
        if (nextIdx >= 0) {
          activeModelIndex = nextIdx;
          fallbackCooldownUntil = Date.now() + FALLBACK_COOLDOWN_MS;
        }
        console.warn(
          `[Gemini] Límite de tokens/cuota en ${model}; cambiando automáticamente a ${nextModel}.`,
        );
        continue;
      }
      throw err;
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('Error al consultar la API de Gemini.');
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
): CpuLetrasPlay | undefined {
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

interface VerifyGeminiResult {
  valid: boolean;
  reason: string;
  bestWords?: RackWordMatch[];
  cpuPlay?: CpuLetrasPlay;
  modelUsed?: GeminiModelId;
}

async function verifyWordWithGemini(
  ai: GoogleGenAI,
  word: string,
  rack: string[],
  includeSuggestions: boolean,
  cpuDifficulty?: CpuDifficulty,
): Promise<VerifyGeminiResult> {
  const wantRackWords = includeSuggestions && rack.length >= 2;
  const rackStr = rack.map((c) => normalizeSpanishWord(c)).join(', ');

  const prompt = wantRackWords
    ? `1) Verifica si la palabra española "${word}" es válida según las reglas oficiales del concurso Cifras y Letras (España / RAE).\n2) Además, a partir únicamente de estas ${rack.length} fichas disponibles [${rackStr}] (cada ficha puede usarse como máximo una vez), sugiere hasta 12 palabras españolas válidas reales (priorizando las más largas de 5 a ${rack.length} letras y también algunas de 3-4 letras).`
    : `Verifica si la palabra española "${word}" es válida según las reglas oficiales del concurso Cifras y Letras (España / RAE).`;

  const responseSchema = wantRackWords
    ? {
        type: Type.OBJECT,
        properties: {
          valid: {
            type: Type.BOOLEAN,
            description:
              'true solo si la palabra existe oficialmente en español y es válida en Cifras y Letras.',
          },
          reason: {
            type: Type.STRING,
            description:
              'Explicación breve en español (máximo 14 palabras) sobre su validez o motivo de rechazo.',
          },
          suggestions: {
            type: Type.ARRAY,
            description:
              'Lista de palabras españolas reales válidas formables usando únicamente el atril dado.',
            items: {
              type: Type.OBJECT,
              properties: {
                word: { type: Type.STRING },
                detail: { type: Type.STRING },
              },
              required: ['word', 'detail'],
            },
          },
        },
        required: ['valid', 'reason', 'suggestions'],
      }
    : {
        type: Type.OBJECT,
        properties: {
          valid: {
            type: Type.BOOLEAN,
            description:
              'true solo si la palabra existe oficialmente en español y es válida en Cifras y Letras.',
          },
          reason: {
            type: Type.STRING,
            description:
              'Explicación breve en español (máximo 14 palabras) sobre su validez o motivo de rechazo.',
          },
        },
        required: ['valid', 'reason'],
      };

  const { rawText, modelUsed } = await generateJsonWithModelFallback(ai, {
    contents: prompt,
    systemInstruction:
      'Eres el juez lingüístico oficial de Cifras y Letras España. Responde únicamente en JSON validando si la palabra existe en el español estándar (DRAE/RAE): se aceptan sustantivos comunes, adjetivos, adverbios, infinitivos y formas verbales conjugadas reales (sin plurales/femeninos inventados ni neologismos no recogidos). Se rechazan siglas, abreviaturas, símbolos, palabras en otros idiomas, interjecciones raras o nombres propios. Si se te piden sugerencias para un atril, propón exclusivamente palabras españolas reales formables con las letras exactas del atril sin exceder la frecuencia de cada letra. Tu explicación ("reason") debe ir en español natural y ser breve (máximo 14 palabras).',
    responseSchema,
  });

  const parsed = JSON.parse(rawText) as {
    valid?: unknown;
    reason?: unknown;
    suggestions?: unknown;
  };
  if (typeof parsed.valid !== 'boolean') {
    throw new Error('Formato de verificación inesperado desde Gemini.');
  }

  const bestWords = wantRackWords
    ? sanitizeRackSuggestions(parsed.suggestions, rack)
    : undefined;

  return {
    valid: parsed.valid,
    reason:
      typeof parsed.reason === 'string' && parsed.reason.trim().length > 0
        ? parsed.reason.trim()
        : parsed.valid
          ? 'Palabra válida reconocida por el diccionario español.'
          : 'Palabra no válida según las reglas del concurso.',
    bestWords,
    cpuPlay: bestWords ? pickCpuFromSuggestions(bestWords, cpuDifficulty) : undefined,
    modelUsed,
  };
}

async function solveRackWithGemini(
  ai: GoogleGenAI,
  rack: string[],
  cpuDifficulty?: CpuDifficulty,
): Promise<{
  bestWords: RackWordMatch[];
  cpuPlay?: CpuLetrasPlay;
  modelUsed: GeminiModelId;
}> {
  const rackStr = rack.map((c) => normalizeSpanishWord(c)).join(', ');
  const { rawText, modelUsed } = await generateJsonWithModelFallback(ai, {
    contents: `Dado este atril de ${rack.length} fichas de Cifras y Letras España: [${rackStr}], encuentra hasta 16 palabras españolas reales y válidas en la RAE (cada ficha del atril solo puede usarse una vez por palabra). Incluye las más largas posibles (6-${rack.length} letras) y algunas de 3-5 letras.`,
    systemInstruction:
      'Eres el juez experto de Cifras y Letras España. Devuelve únicamente un JSON con palabras españolas reales del diccionario oficial (sustantivos, adjetivos, infinitivos, conjugaciones reales; nunca nombres propios ni siglas) formables estrictamente con las letras del atril dado sin repetir más fichas de las disponibles.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        suggestions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              word: { type: Type.STRING },
              detail: { type: Type.STRING },
            },
            required: ['word', 'detail'],
          },
        },
      },
      required: ['suggestions'],
    },
  });

  const parsed = JSON.parse(rawText) as { suggestions?: unknown };
  const bestWords = sanitizeRackSuggestions(parsed.suggestions, rack);
  return {
    bestWords,
    cpuPlay: pickCpuFromSuggestions(bestWords, cpuDifficulty),
    modelUsed,
  };
}

type AvatarColor = 'cyan' | 'amber' | 'emerald' | 'rose' | 'violet';
type RoomStatus = 'lobby' | 'playing' | 'round_results' | 'finished';
type GamePhase = 'cifras' | 'letras';

interface StoredUser {
  uid: string;
  email: string;
  displayName: string;
  provider: 'email' | 'quick';
  passwordSalt: string;
  passwordHash: string;
  avatarColor: AvatarColor;
  totalPoints: number;
  roundsPlayed: number;
  gamesPlayed: number;
  exactCifrasCount: number;
  longestWord: string;
  multiplayerWins: number;
  createdAt: number;
  updatedAt: number;
}

interface StoredRoomPlayer {
  uid: string;
  roomPin: string;
  hostUid: string;
  displayName: string;
  avatarColor: AvatarColor;
  score: number;
  lastRoundPoints: number;
  lastRoundAnswer: string;
  lastRoundDetail: string;
  lastSubmittedRound: number;
  streak: number;
}

interface StoredRoomSubmission {
  uid: string;
  roomPin: string;
  hostUid: string;
  roundIndex: number;
  phase: GamePhase;
  answer: string;
  numericValue: number;
  points: number;
  detail: string;
  elapsedMs: number;
}

interface StoredRoom {
  roomPin: string;
  hostUid: string;
  hostName: string;
  title: string;
  status: RoomStatus;
  totalRounds: number;
  roundIndex: number;
  roundPhase: GamePhase;
  cifrasSeconds: number;
  letrasSeconds: number;
  roundStartedAtMs: number;
  roundEndsAtMs: number;
  target: number;
  numbers: number[];
  letters: string[];
  bestPossible: string;
  players: Record<string, StoredRoomPlayer>;
  submissions: Record<string, StoredRoomSubmission>;
  updatedAt: number;
}

interface StudioStoreData {
  users: Record<string, StoredUser>;
  rooms: Record<string, StoredRoom>;
}

const VALID_AVATAR_COLORS = new Set<AvatarColor>([
  'cyan',
  'amber',
  'emerald',
  'rose',
  'violet',
]);

const DATA_DIR = path.resolve(__dirname, '.cyl-data');
const STORE_PATH = path.resolve(DATA_DIR, 'studio-store.json');

const SESSION_SECRET =
  process.env.AUTH_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;

function loadStudioStore(): StudioStoreData {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StudioStoreData>;
      return {
        users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
        rooms: parsed.rooms && typeof parsed.rooms === 'object' ? parsed.rooms : {},
      };
    }
  } catch (err) {
    console.warn('[Store] No se pudo leer studio-store.json, iniciando limpio:', err);
  }
  return { users: {}, rooms: {} };
}

const studioStore: StudioStoreData = loadStudioStore();
let persistPending = false;

function schedulePersistStore(): void {
  if (persistPending) return;
  persistPending = true;
  setTimeout(() => {
    persistPending = false;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmpPath = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(studioStore), 'utf8');
      fs.renameSync(tmpPath, STORE_PATH);
    } catch (err) {
      console.error('[Store] Error al guardar studio-store.json:', err);
    }
  }, 150);
}

function pickAvatarColor(seed: string): AvatarColor {
  const list: AvatarColor[] = ['cyan', 'amber', 'emerald', 'rose', 'violet'];
  let sum = 0;
  for (let i = 0; i < seed.length; i++) sum += seed.charCodeAt(i);
  return list[sum % list.length];
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signSessionToken(uid: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid, exp: Date.now() + SESSION_TTL_MS }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): string | null {
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as { uid?: unknown; exp?: unknown };
    if (
      typeof decoded.uid !== 'string' ||
      typeof decoded.exp !== 'number' ||
      Date.now() > decoded.exp
    ) {
      return null;
    }
    return decoded.uid;
  } catch {
    return null;
  }
}

function toPublicProfile(u: StoredUser) {
  return {
    uid: u.uid,
    displayName: u.displayName,
    email: u.email,
    provider: u.provider,
    avatarColor: u.avatarColor,
    totalPoints: u.totalPoints,
    roundsPlayed: u.roundsPlayed,
    gamesPlayed: u.gamesPlayed,
    exactCifrasCount: u.exactCifrasCount,
    longestWord: u.longestWord,
    multiplayerWins: u.multiplayerWins,
  };
}

interface AuthedRequest extends Request {
  authUser?: StoredUser;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesión requerida. Inicia sesión para continuar.' });
    return;
  }
  const token = header.slice(7).trim();
  const uid = verifySessionToken(token);
  if (!uid || !studioStore.users[uid]) {
    res.status(401).json({ error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' });
    return;
  }
  req.authUser = studioStore.users[uid];
  next();
}

function clampServerInt(n: unknown, min: number, max: number, fallback: number): number {
  const num = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

const roomSseClients = new Map<string, Set<{ uid: string; res: Response }>>();

function buildRoomSnapshotForUser(room: StoredRoom, uid: string) {
  const players = Object.values(room.players).sort(
    (a, b) =>
      b.score - a.score ||
      b.streak - a.streak ||
      a.displayName.localeCompare(b.displayName, 'es'),
  );
  const mySubmission = room.submissions[`${room.roundIndex}_${uid}`] ?? null;
  const hostSubmissions =
    room.hostUid === uid
      ? Object.values(room.submissions).filter((s) => s.roundIndex === room.roundIndex)
      : [];
  const { players: _p, submissions: _s, updatedAt: _u, ...publicRoom } = room;
  return {
    room: publicRoom,
    players,
    mySubmission,
    hostSubmissions,
  };
}

function broadcastRoomUpdate(pin: string): void {
  const room = studioStore.rooms[pin];
  const clients = roomSseClients.get(pin);
  if (!room || !clients || clients.size === 0) return;
  for (const client of clients) {
    try {
      const payload = buildRoomSnapshotForUser(room, client.uid);
      client.res.write(`event: state\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      clients.delete(client);
    }
  }
}

async function startServer() {
  const app = express();
  const httpServer = createHttpServer(app);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      app: 'Cifras y Letras TV',
      runtime: 'express-node',
      authService: 'cl-studio-native',
      multiplayerService: 'cl-sse-realtime',
      activeRooms: Object.keys(studioStore.rooms).length,
      registeredUsers: Object.keys(studioStore.users).length,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      timestamp: new Date().toISOString(),
    });
  });

  // --- Native C&L Studio Auth Routes (No MFA / Firebase Console needed) ---
  app.post('/api/auth/register', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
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
      res.status(400).json({ error: 'Escribe un nombre de al menos 2 caracteres.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Introduce un correo electrónico válido.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'La contraseña debe tener entre 6 y 128 caracteres.' });
      return;
    }

    const exists = Object.values(studioStore.users).some(
      (u) => u.provider === 'email' && u.email === email,
    );
    if (exists) {
      res.status(409).json({
        error: 'Ya existe una cuenta registrada con ese correo electrónico.',
      });
      return;
    }

    const uid = `usr_${crypto.randomUUID()}`;
    const salt = crypto.randomBytes(16).toString('hex');
    const now = Date.now();
    const user: StoredUser = {
      uid,
      email,
      displayName,
      provider: 'email',
      passwordSalt: salt,
      passwordHash: hashPassword(password, salt),
      avatarColor: pickAvatarColor(uid),
      totalPoints: 0,
      roundsPlayed: 0,
      gamesPlayed: 0,
      exactCifrasCount: 0,
      longestWord: '',
      multiplayerWins: 0,
      createdAt: now,
      updatedAt: now,
    };
    studioStore.users[uid] = user;
    schedulePersistStore();

    res.status(201).json({
      token: signSessionToken(uid),
      profile: toPublicProfile(user),
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { email?: unknown; password?: unknown };
    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Introduce tu correo y contraseña.' });
      return;
    }

    const user = Object.values(studioStore.users).find(
      (u) => u.provider === 'email' && u.email === email,
    );
    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
      return;
    }

    res.json({
      token: signSessionToken(user.uid),
      profile: toPublicProfile(user),
    });
  });

  app.post('/api/auth/quick', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      displayName?: unknown;
      avatarColor?: unknown;
    };
    const displayName =
      typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 40) : '';
    if (displayName.length < 2) {
      res.status(400).json({ error: 'Escribe un apodo de al menos 2 caracteres.' });
      return;
    }

    const uid = `qck_${crypto.randomUUID()}`;
    const avatarColor =
      typeof body.avatarColor === 'string' &&
      VALID_AVATAR_COLORS.has(body.avatarColor as AvatarColor)
        ? (body.avatarColor as AvatarColor)
        : pickAvatarColor(uid);
    const now = Date.now();
    const user: StoredUser = {
      uid,
      email: '',
      displayName,
      provider: 'quick',
      passwordSalt: '',
      passwordHash: '',
      avatarColor,
      totalPoints: 0,
      roundsPlayed: 0,
      gamesPlayed: 0,
      exactCifrasCount: 0,
      longestWord: '',
      multiplayerWins: 0,
      createdAt: now,
      updatedAt: now,
    };
    studioStore.users[uid] = user;
    schedulePersistStore();

    res.status(201).json({
      token: signSessionToken(uid),
      profile: toPublicProfile(user),
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ profile: toPublicProfile(req.authUser!) });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const body = (req.body ?? {}) as {
      avatarColor?: unknown;
      displayName?: unknown;
      totalPoints?: unknown;
      roundsPlayed?: unknown;
      gamesPlayed?: unknown;
      exactCifrasCount?: unknown;
      longestWord?: unknown;
      incrementMultiplayerWin?: unknown;
    };

    if (
      typeof body.avatarColor === 'string' &&
      VALID_AVATAR_COLORS.has(body.avatarColor as AvatarColor)
    ) {
      user.avatarColor = body.avatarColor as AvatarColor;
    }
    if (typeof body.displayName === 'string') {
      const clean = body.displayName.trim().slice(0, 40);
      if (clean.length >= 2) user.displayName = clean;
    }
    if (typeof body.totalPoints === 'number' && Number.isFinite(body.totalPoints)) {
      user.totalPoints = Math.max(user.totalPoints, Math.round(body.totalPoints));
    }
    if (typeof body.roundsPlayed === 'number' && Number.isFinite(body.roundsPlayed)) {
      user.roundsPlayed = Math.max(user.roundsPlayed, Math.round(body.roundsPlayed));
    }
    if (typeof body.gamesPlayed === 'number' && Number.isFinite(body.gamesPlayed)) {
      user.gamesPlayed = Math.max(user.gamesPlayed, Math.round(body.gamesPlayed));
    }
    if (
      typeof body.exactCifrasCount === 'number' &&
      Number.isFinite(body.exactCifrasCount)
    ) {
      user.exactCifrasCount = Math.max(
        user.exactCifrasCount,
        Math.round(body.exactCifrasCount),
      );
    }
    if (typeof body.longestWord === 'string') {
      const cleaned = body.longestWord.trim().toUpperCase().slice(0, 24);
      if (cleaned.length > user.longestWord.length) {
        user.longestWord = cleaned;
      }
    }
    if (body.incrementMultiplayerWin === true) {
      user.multiplayerWins += 1;
    }

    user.updatedAt = Date.now();
    schedulePersistStore();
    res.json({ profile: toPublicProfile(user) });
  });

  // --- Real-Time SSE Multiplayer Room Routes ---
  app.post('/api/multiplayer/rooms', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const body = (req.body ?? {}) as {
      hostName?: unknown;
      title?: unknown;
      totalRounds?: unknown;
      cifrasSeconds?: unknown;
      letrasSeconds?: unknown;
      avatarColor?: unknown;
    };

    const hostName =
      (typeof body.hostName === 'string' && body.hostName.trim().slice(0, 40)) ||
      user.displayName;
    const title =
      (typeof body.title === 'string' && body.title.trim().slice(0, 60)) ||
      `Plató de ${hostName}`.slice(0, 60);
    const totalRounds = clampServerInt(body.totalRounds, 2, 16, 6);
    const cifrasSeconds = clampServerInt(body.cifrasSeconds, 15, 90, 40);
    const letrasSeconds = clampServerInt(body.letrasSeconds, 15, 90, 30);
    const avatarColor =
      typeof body.avatarColor === 'string' &&
      VALID_AVATAR_COLORS.has(body.avatarColor as AvatarColor)
        ? (body.avatarColor as AvatarColor)
        : user.avatarColor;

    let roomPin = '';
    for (let i = 0; i < 12; i++) {
      const candidate = String(Math.floor(100000 + Math.random() * 900000));
      if (!studioStore.rooms[candidate]) {
        roomPin = candidate;
        break;
      }
    }
    if (!roomPin) {
      res.status(503).json({ error: 'No hay PINs disponibles en este momento.' });
      return;
    }

    const room: StoredRoom = {
      roomPin,
      hostUid: user.uid,
      hostName,
      title,
      status: 'lobby',
      totalRounds,
      roundIndex: 0,
      roundPhase: 'cifras',
      cifrasSeconds,
      letrasSeconds,
      roundStartedAtMs: 0,
      roundEndsAtMs: 0,
      target: 0,
      numbers: [],
      letters: [],
      bestPossible: '',
      players: {
        [user.uid]: {
          uid: user.uid,
          roomPin,
          hostUid: user.uid,
          displayName: hostName.slice(0, 32),
          avatarColor,
          score: 0,
          lastRoundPoints: 0,
          lastRoundAnswer: '',
          lastRoundDetail: '',
          lastSubmittedRound: -1,
          streak: 0,
        },
      },
      submissions: {},
      updatedAt: Date.now(),
    };
    studioStore.rooms[roomPin] = room;
    schedulePersistStore();
    res.status(201).json({
      roomPin,
      ...buildRoomSnapshotForUser(room, user.uid),
    });
  });

  app.post(
    '/api/multiplayer/rooms/:pin/join',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const user = req.authUser!;
      const pin = String(req.params.pin ?? '').replace(/\D/g, '').slice(0, 6);
      if (!/^[0-9]{6}$/.test(pin)) {
        res.status(400).json({ error: 'El PIN de sala debe tener 6 dígitos.' });
        return;
      }
      const room = studioStore.rooms[pin];
      if (!room) {
        res.status(404).json({ error: `No existe ninguna sala activa con el PIN ${pin}.` });
        return;
      }
      if (room.status === 'finished') {
        res.status(400).json({ error: 'Esta partida ya ha terminado.' });
        return;
      }

      const body = (req.body ?? {}) as {
        displayName?: unknown;
        avatarColor?: unknown;
      };
      const displayName =
        (typeof body.displayName === 'string' && body.displayName.trim().slice(0, 32)) ||
        user.displayName.slice(0, 32) ||
        'Concursante';
      const avatarColor =
        typeof body.avatarColor === 'string' &&
        VALID_AVATAR_COLORS.has(body.avatarColor as AvatarColor)
          ? (body.avatarColor as AvatarColor)
          : user.avatarColor;

      const existing = room.players[user.uid];
      if (!existing) {
        room.players[user.uid] = {
          uid: user.uid,
          roomPin: pin,
          hostUid: room.hostUid,
          displayName,
          avatarColor,
          score: 0,
          lastRoundPoints: 0,
          lastRoundAnswer: '',
          lastRoundDetail: '',
          lastSubmittedRound: -1,
          streak: 0,
        };
      } else if (room.status === 'lobby') {
        existing.displayName = displayName;
        existing.avatarColor = avatarColor;
      }
      room.updatedAt = Date.now();
      schedulePersistStore();
      broadcastRoomUpdate(pin);
      res.json(buildRoomSnapshotForUser(room, user.uid));
    },
  );

  app.delete(
    '/api/multiplayer/rooms/:pin/leave',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const user = req.authUser!;
      const pin = String(req.params.pin ?? '').replace(/\D/g, '').slice(0, 6);
      const room = studioStore.rooms[pin];
      if (room && room.players[user.uid]) {
        delete room.players[user.uid];
        room.updatedAt = Date.now();
        schedulePersistStore();
        broadcastRoomUpdate(pin);
      }
      res.json({ ok: true });
    },
  );

  app.get(
    '/api/multiplayer/rooms/:pin/state',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const user = req.authUser!;
      const pin = String(req.params.pin ?? '').replace(/\D/g, '').slice(0, 6);
      const room = studioStore.rooms[pin];
      if (!room) {
        res.status(404).json({ error: 'Sala no encontrada.' });
        return;
      }
      res.json(buildRoomSnapshotForUser(room, user.uid));
    },
  );

  app.get(
    '/api/multiplayer/rooms/:pin/stream',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const user = req.authUser!;
      const pin = String(req.params.pin ?? '').replace(/\D/g, '').slice(0, 6);
      const room = studioStore.rooms[pin];
      if (!room) {
        res.status(404).json({ error: 'Sala no encontrada.' });
        return;
      }

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const client = { uid: user.uid, res };
      let set = roomSseClients.get(pin);
      if (!set) {
        set = new Set();
        roomSseClients.set(pin, set);
      }
      set.add(client);

      const initial = buildRoomSnapshotForUser(room, user.uid);
      res.write(`event: state\ndata: ${JSON.stringify(initial)}\n\n`);

      const heartbeat = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(heartbeat);
        }
      }, 20000);

      req.on('close', () => {
        clearInterval(heartbeat);
        const currentSet = roomSseClients.get(pin);
        if (currentSet) {
          currentSet.delete(client);
          if (currentSet.size === 0) roomSseClients.delete(pin);
        }
      });
    },
  );

  app.post(
    '/api/multiplayer/rooms/:pin/start-round',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const user = req.authUser!;
      const pin = String(req.params.pin ?? '').replace(/\D/g, '').slice(0, 6);
      const room = studioStore.rooms[pin];
      if (!room) {
        res.status(404).json({ error: 'Sala no encontrada.' });
        return;
      }
      if (room.hostUid !== user.uid) {
        res.status(403).json({ error: 'Solo el anfitrión puede iniciar la ronda.' });
        return;
      }

      const body = (req.body ?? {}) as {
        roundIndex?: unknown;
        target?: unknown;
        numbers?: unknown;
        letters?: unknown;
      };
      const roundIndex = clampServerInt(body.roundIndex, 0, room.totalRounds - 1, 0);
      const phase: GamePhase = roundIndex % 2 === 0 ? 'cifras' : 'letras';
      const now = Date.now();
      const durationMs =
        (phase === 'cifras' ? room.cifrasSeconds : room.letrasSeconds) * 1000;

      const numbers = Array.isArray(body.numbers)
        ? body.numbers
            .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
            .slice(0, 6)
        : [];
      const letters = Array.isArray(body.letters)
        ? body.letters
            .filter((l): l is string => typeof l === 'string')
            .map((l) => normalizeSpanishWord(l))
            .filter((l) => /^[A-ZÑ]$/.test(l))
            .slice(0, 10)
        : [];

      room.status = 'playing';
      room.roundIndex = roundIndex;
      room.roundPhase = phase;
      room.target = phase === 'cifras' ? clampServerInt(body.target, 101, 1999, 500) : 0;
      room.numbers = phase === 'cifras' ? numbers : [];
      room.letters = phase === 'letras' ? letters : [];
      room.bestPossible = '';
      room.roundStartedAtMs = now;
      room.roundEndsAtMs = now + durationMs;
      room.updatedAt = now;

      schedulePersistStore();
      broadcastRoomUpdate(pin);
      res.json(buildRoomSnapshotForUser(room, user.uid));
    },
  );

  app.post(
    '/api/multiplayer/rooms/:pin/submit',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const user = req.authUser!;
      const pin = String(req.params.pin ?? '').replace(/\D/g, '').slice(0, 6);
      const room = studioStore.rooms[pin];
      if (!room) {
        res.status(404).json({ error: 'Sala no encontrada.' });
        return;
      }
      if (!room.players[user.uid]) {
        res.status(403).json({ error: 'No perteneces a esta sala.' });
        return;
      }

      const body = (req.body ?? {}) as {
        roundIndex?: unknown;
        phase?: unknown;
        answer?: unknown;
        numericValue?: unknown;
        points?: unknown;
        detail?: unknown;
        elapsedMs?: unknown;
      };
      const roundIndex = clampServerInt(body.roundIndex, 0, room.totalRounds - 1, room.roundIndex);
      if (roundIndex !== room.roundIndex) {
        res.status(409).json({ error: 'La ronda ya ha avanzado.' });
        return;
      }

      const subKey = `${roundIndex}_${user.uid}`;
      const submission: StoredRoomSubmission = {
        uid: user.uid,
        roomPin: pin,
        hostUid: room.hostUid,
        roundIndex,
        phase: body.phase === 'letras' ? 'letras' : 'cifras',
        answer:
          typeof body.answer === 'string' && body.answer.trim()
            ? body.answer.trim().slice(0, 80)
            : '-',
        numericValue: clampServerInt(body.numericValue, 0, 1000000000, 0),
        points: clampServerInt(body.points, 0, 20, 0),
        detail:
          typeof body.detail === 'string' && body.detail.trim()
            ? body.detail.trim().slice(0, 140)
            : 'Respuesta registrada',
        elapsedMs: clampServerInt(body.elapsedMs, 0, 300000, 0),
      };
      room.submissions[subKey] = submission;
      room.updatedAt = Date.now();
      schedulePersistStore();
      broadcastRoomUpdate(pin);
      res.json({ ok: true, submission });
    },
  );

  app.post(
    '/api/multiplayer/rooms/:pin/finalize',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const user = req.authUser!;
      const pin = String(req.params.pin ?? '').replace(/\D/g, '').slice(0, 6);
      const room = studioStore.rooms[pin];
      if (!room) {
        res.status(404).json({ error: 'Sala no encontrada.' });
        return;
      }
      if (room.hostUid !== user.uid) {
        res.status(403).json({ error: 'Solo el anfitrión puede cerrar la ronda.' });
        return;
      }

      const body = (req.body ?? {}) as {
        bestPossible?: unknown;
        speedBonusEnabled?: unknown;
      };
      const speedBonusEnabled = body.speedBonusEnabled !== false;
      const durationMs = Math.max(
        1000,
        (room.roundPhase === 'cifras' ? room.cifrasSeconds : room.letrasSeconds) * 1000,
      );

      room.status = 'round_results';
      room.bestPossible =
        typeof body.bestPossible === 'string' && body.bestPossible.trim()
          ? body.bestPossible.trim().slice(0, 140)
          : 'Sin solución óptima';

      for (const player of Object.values(room.players)) {
        const sub = room.submissions[`${room.roundIndex}_${player.uid}`];
        let earned = 0;
        let answer = 'Sin respuesta';
        let detail = 'Tiempo agotado';

        if (sub) {
          answer = sub.answer.slice(0, 80);
          detail = sub.detail.slice(0, 140);
          if (sub.points > 0) {
            const timeRatio = Math.max(0, 1 - sub.elapsedMs / durationMs);
            const speedBonus = speedBonusEnabled ? Math.round(timeRatio * 5) : 0;
            earned = clampServerInt(sub.points + speedBonus, 0, 30, sub.points);
            if (speedBonus > 0) {
              detail = `${detail} · +${speedBonus} rapidez`.slice(0, 140);
            }
          }
        }

        player.score += earned;
        player.lastRoundPoints = earned;
        player.lastRoundAnswer = answer;
        player.lastRoundDetail = detail;
        player.lastSubmittedRound = room.roundIndex;
        player.streak = earned > 0 ? player.streak + 1 : 0;
      }

      room.updatedAt = Date.now();
      schedulePersistStore();
      broadcastRoomUpdate(pin);
      res.json(buildRoomSnapshotForUser(room, user.uid));
    },
  );

  app.post(
    '/api/multiplayer/rooms/:pin/finish',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const user = req.authUser!;
      const pin = String(req.params.pin ?? '').replace(/\D/g, '').slice(0, 6);
      const room = studioStore.rooms[pin];
      if (!room) {
        res.status(404).json({ error: 'Sala no encontrada.' });
        return;
      }
      if (room.hostUid !== user.uid) {
        res.status(403).json({ error: 'Solo el anfitrión puede finalizar la partida.' });
        return;
      }

      room.status = 'finished';
      room.updatedAt = Date.now();
      schedulePersistStore();
      broadcastRoomUpdate(pin);
      res.json(buildRoomSnapshotForUser(room, user.uid));
    },
  );

  app.post('/api/verify-word', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        word?: unknown;
        rackLetters?: unknown;
        includeSuggestions?: unknown;
        cpuDifficulty?: unknown;
      };
      if (typeof body.word !== 'string') {
        res.status(400).json({ error: 'Debes enviar una palabra de texto.' });
        return;
      }

      const rack = Array.isArray(body.rackLetters)
        ? body.rackLetters
            .filter((item): item is string => typeof item === 'string')
            .map((s) => normalizeSpanishWord(s))
            .filter((s) => /^[A-ZÑ]$/.test(s))
        : [];
      const includeSuggestions = body.includeSuggestions === true;
      const cpuDifficulty =
        body.cpuDifficulty === 'aprendiz' ||
        body.cpuDifficulty === 'concursante' ||
        body.cpuDifficulty === 'maestro'
          ? body.cpuDifficulty
          : undefined;

      const normalized = normalizeSpanishWord(body.word);
      if (normalized.length < 2 || normalized.length > 20 || !/^[A-ZÑ]+$/.test(normalized)) {
        res.json({
          ok: true,
          word: normalized,
          valid: false,
          reason: 'La palabra debe contener al menos 2 letras españolas válidas.',
        });
        return;
      }

      if (rack.length > 0 && !canFormFromRack(normalized, rack)) {
        res.json({
          ok: true,
          word: normalized,
          valid: false,
          reason: 'La palabra usa letras que no estaban disponibles en el atril.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'No hay clave GEMINI_API_KEY configurada en el servidor (Settings > Secrets).',
        });
        return;
      }

      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const result = await verifyWordWithGemini(
            ai,
            normalized,
            rack,
            includeSuggestions,
            cpuDifficulty,
          );
          res.json({
            ok: true,
            word: normalized,
            valid: result.valid,
            reason: result.reason,
            bestWords: result.bestWords,
            cpuPlay: result.cpuPlay,
          });
          return;
        } catch (err) {
          lastErr = err;
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 350));
          }
        }
      }

      const errMessage =
        lastErr instanceof Error
          ? lastErr.message
          : 'Error al consultar la API de Gemini.';
      res.status(502).json({
        error: `No se pudo completar la verificación con Gemini: ${errMessage}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error interno del servidor.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/solve-rack', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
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
        res.status(400).json({
          error: 'Debes enviar un atril de entre 2 y 10 letras válidas.',
        });
        return;
      }

      const cpuDifficulty =
        body.cpuDifficulty === 'aprendiz' ||
        body.cpuDifficulty === 'concursante' ||
        body.cpuDifficulty === 'maestro'
          ? body.cpuDifficulty
          : undefined;

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'No hay clave GEMINI_API_KEY configurada en el servidor (Settings > Secrets).',
        });
        return;
      }

      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const solved = await solveRackWithGemini(ai, rack, cpuDifficulty);
          res.json({
            ok: true,
            bestWords: solved.bestWords,
            cpuPlay: solved.cpuPlay,
          });
          return;
        } catch (err) {
          lastErr = err;
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 350));
          }
        }
      }

      const errMessage =
        lastErr instanceof Error
          ? lastErr.message
          : 'Error al consultar la API de Gemini.';
      res.status(502).json({
        error: `No se pudo resolver el atril con Gemini: ${errMessage}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error interno del servidor.';
      res.status(500).json({ error: msg });
    }
  });

  if (!IS_PROD) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    if (hmrDisabled) {
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(`const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay {
  close() {}
}
`);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: hmrDisabled ? false : { server: httpServer },
        hmr: !hmrDisabled,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Cifras y Letras TV server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
