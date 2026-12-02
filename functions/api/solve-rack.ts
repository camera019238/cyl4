interface PagesEnv {
  GEMINI_API_KEY?: string;
}

interface PagesContext {
  request: Request;
  env: PagesEnv;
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
  if (
    status === 503 ||
    status === 429 ||
    status === 404 ||
    status === 500 ||
    status === 502 ||
    status === 504
  ) {
    return true;
  }
  return /503|502|504|500|429|404|unavailable|overload|high.?demand|service.?unavailable|temporarily|try.?again|token|max_tokens|resource_exhausted|quota|rate.?limit|limit|exceeded|too.?large|context|tpm|tpd|rpm|not.?found|unsupported|not.?supported|unknown.?model/i.test(
    message,
  );
}

async function solveRackWithModelFallback(apiKey: string, rack: string[]) {
  const rackStr = rack.join(', ');
  const modelOrder = getPreferredModelOrder();
  let lastErr: Error | null = null;

  for (let i = 0; i < modelOrder.length; i++) {
    const model = modelOrder[i];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const generationConfig: Record<string, unknown> = {
      responseMimeType: 'application/json',
      responseSchema: {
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
    };
    if (model !== 'gemini-2.5-flash') {
      generationConfig.thinkingConfig = {
        thinkingLevel: model === 'gemini-3.1-flash-lite' ? 'MINIMAL' : 'LOW',
      };
    }

    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'User-Agent': 'aistudio-build',
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text: 'Eres el juez experto de Cifras y Letras España. Devuelve únicamente un JSON con palabras españolas reales del diccionario oficial (sustantivos, adjetivos, infinitivos, conjugaciones reales; nunca nombres propios ni siglas) formables estrictamente con las letras del atril dado sin repetir más fichas de las disponibles.',
            },
          ],
        },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Dado este atril de ${rack.length} fichas de Cifras y Letras España: [${rackStr}], encuentra hasta 16 palabras españolas reales y válidas en la RAE (cada ficha del atril solo puede usarse una vez por palabra). Incluye las más largas posibles (6-${rack.length} letras) y algunas de 3-5 letras.`,
              },
            ],
          },
        ],
        generationConfig,
      }),
    });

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
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('') ?? ''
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
      const err = new Error('Gemini devolvió una respuesta vacía.');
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

    try {
      return JSON.parse(rawText) as { suggestions?: unknown };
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

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, { status: 204 });
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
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

    const apiKey = context.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return Response.json(
        {
          error:
            'Falta GEMINI_API_KEY en Cloudflare Pages (Settings > Environment variables).',
        },
        { status: 503 },
      );
    }

    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const parsed = await solveRackWithModelFallback(apiKey, rack);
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
        lastErr = err;
        if (attempt === 0) await new Promise((r) => setTimeout(r, 350));
      }
    }

    const errMessage =
      lastErr instanceof Error
        ? lastErr.message
        : 'Error al consultar la API de Gemini.';
    return Response.json(
      { error: `No se pudo resolver el atril con Gemini: ${errMessage}` },
      { status: 502 },
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Error interno del servidor.';
    return Response.json({ error: msg }, { status: 500 });
  }
}
