import type { CpuDifficulty } from './cifras';
import type { RackWordMatch } from './dictionary';

export interface CpuLetrasPlay {
  word: string;
  points: number;
  detail: string;
}

export type VerifyWordApiResponse =
  | {
      ok: true;
      word: string;
      valid: boolean;
      reason: string;
      bestWords?: RackWordMatch[];
      cpuPlay?: CpuLetrasPlay;
    }
  | {
      ok: false;
      error: string;
    };

export type SolveRackApiResponse =
  | {
      ok: true;
      bestWords: RackWordMatch[];
      cpuPlay?: CpuLetrasPlay;
    }
  | {
      ok: false;
      error: string;
    };

export async function verifyWordViaApi(
  word: string,
  rackLetters?: string[],
  options?: {
    includeSuggestions?: boolean;
    cpuDifficulty?: CpuDifficulty;
  },
): Promise<VerifyWordApiResponse> {
  try {
    const resp = await fetch('/api/verify-word', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        word,
        rackLetters,
        includeSuggestions: options?.includeSuggestions ?? false,
        cpuDifficulty: options?.cpuDifficulty,
      }),
    });

    const contentType = (resp.headers.get('content-type') ?? '').toLowerCase();
    if (!contentType.includes('json')) {
      return {
        ok: false,
        error:
          'La ruta /api/verify-word no devolvió JSON. En Cloudflare Pages asegúrate de desplegar con functions/ y GEMINI_API_KEY.',
      };
    }

    const data = (await resp.json().catch(() => ({}))) as {
      word?: string;
      valid?: boolean;
      reason?: string;
      bestWords?: RackWordMatch[];
      cpuPlay?: CpuLetrasPlay;
      error?: string;
    };

    if (!resp.ok || typeof data.valid !== 'boolean') {
      return {
        ok: false,
        error:
          data.error ??
          'No se pudo verificar la palabra con la API de Gemini.',
      };
    }

    return {
      ok: true,
      word: data.word ?? word.trim().toUpperCase(),
      valid: data.valid,
      reason:
        data.reason ??
        (data.valid
          ? 'Palabra aceptada por el diccionario español.'
          : 'Palabra no aceptada según el diccionario español.'),
      bestWords: Array.isArray(data.bestWords) ? data.bestWords : undefined,
      cpuPlay: data.cpuPlay,
    };
  } catch {
    return {
      ok: false,
      error: 'Error de red al conectar con el servidor de verificación (/api/verify-word).',
    };
  }
}

export async function solveRackViaApi(
  rackLetters: string[],
  cpuDifficulty?: CpuDifficulty,
): Promise<SolveRackApiResponse> {
  try {
    const resp = await fetch('/api/solve-rack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rackLetters,
        cpuDifficulty,
      }),
    });

    const contentType = (resp.headers.get('content-type') ?? '').toLowerCase();
    if (!contentType.includes('json')) {
      return {
        ok: false,
        error:
          'La ruta /api/solve-rack no devolvió JSON. En Cloudflare Pages asegúrate de desplegar con functions/ y GEMINI_API_KEY.',
      };
    }

    const data = (await resp.json().catch(() => ({}))) as {
      bestWords?: RackWordMatch[];
      cpuPlay?: CpuLetrasPlay;
      error?: string;
    };

    if (!resp.ok || !Array.isArray(data.bestWords)) {
      return {
        ok: false,
        error:
          data.error ??
          'No se pudo resolver el atril con la API de Gemini.',
      };
    }

    return {
      ok: true,
      bestWords: data.bestWords,
      cpuPlay: data.cpuPlay,
    };
  } catch {
    return {
      ok: false,
      error: 'Error de red al conectar con /api/solve-rack.',
    };
  }
}
