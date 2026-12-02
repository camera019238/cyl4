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
    const raw = (
      data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ??
      ''
    ).trim();
    if (finishReason === 'MAX_TOKENS' || !raw) {
      const err = new Error(
        finishReason === 'MAX_TOKENS'
          ? 'TOKEN_LIMIT_EXCEEDED: MAX_TOKENS'
          : 'Gemini devolvió una respuesta vacía.',
      );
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
      return JSON.parse(raw) as Record<string, unknown>;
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

export async function onRequestPost(context: {
  request: Request;
  env: { GEMINI_API_KEY?: string };
}): Promise<Response> {
  try {
    const body = (await context.request.json().catch(() => ({}))) as {
      excludeWords?: unknown;
    };
    const excludeWords = Array.isArray(body.excludeWords)
      ? body.excludeWords
          .filter((item): item is string => typeof item === 'string')
          .map((w) => normalizeSpanishWord(w).replace(/[^A-ZÑ]/g, ''))
          .filter(Boolean)
          .slice(0, 20)
      : [];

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
    definition = definition.replace(new RegExp(escapedWord, 'gi'), '_____').slice(0, 140);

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
    return Response.json({ error: msg }, { status: 500 });
  }
}
