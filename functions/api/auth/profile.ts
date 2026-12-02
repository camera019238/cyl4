const VALID_COLORS = new Set(['cyan', 'amber', 'emerald', 'rose', 'violet']);

function extractUidFromRequest(request: Request, token: string): string {
  if (token.startsWith('cf_tok::')) {
    const parts = token.split('::');
    if (parts[1] && /^[a-zA-Z0-9_-]{3,80}$/.test(parts[1])) {
      return parts[1];
    }
  }
  const hdrUid = request.headers.get('X-User-Uid')?.trim() ?? '';
  if (/^[a-zA-Z0-9_-]{3,80}$/.test(hdrUid)) {
    return hdrUid;
  }
  return 'usr_cf_sync';
}

export async function onRequestPatch(context: { request: Request }): Promise<Response> {
  try {
    const authHeader = context.request.headers.get('Authorization') ?? '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return Response.json({ error: 'Sesión no autorizada.' }, { status: 401 });
    }

    const body = (await context.request.json().catch(() => ({}))) as Record<string, unknown>;
    const uid = extractUidFromRequest(context.request, token);
    const avatarColor =
      typeof body.avatarColor === 'string' && VALID_COLORS.has(body.avatarColor)
        ? body.avatarColor
        : 'cyan';
    const longestWord =
      typeof body.longestWord === 'string'
        ? body.longestWord.trim().toUpperCase().replace(/[^A-ZÑ]/g, '').slice(0, 24)
        : '';

    return Response.json(
      {
        ok: true,
        token,
        profile: {
          uid,
          displayName:
            typeof body.displayName === 'string' && body.displayName.trim()
              ? body.displayName.trim().slice(0, 40)
              : 'Concursante',
          email: '',
          provider: uid.startsWith('ggl_')
            ? 'google'
            : uid.startsWith('usr_qck_')
              ? 'quick'
              : 'email',
          avatarColor,
          totalPoints:
            typeof body.totalPoints === 'number' && Number.isFinite(body.totalPoints)
              ? Math.max(0, Math.round(body.totalPoints))
              : 0,
          roundsPlayed:
            typeof body.roundsPlayed === 'number' && Number.isFinite(body.roundsPlayed)
              ? Math.max(0, Math.round(body.roundsPlayed))
              : 0,
          gamesPlayed:
            typeof body.gamesPlayed === 'number' && Number.isFinite(body.gamesPlayed)
              ? Math.max(0, Math.round(body.gamesPlayed))
              : 0,
          exactCifrasCount:
            typeof body.exactCifrasCount === 'number' && Number.isFinite(body.exactCifrasCount)
              ? Math.max(0, Math.round(body.exactCifrasCount))
              : 0,
          longestWord,
          multiplayerWins: body.incrementMultiplayerWin === true ? 1 : 0,
        },
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error interno.';
    return Response.json({ error: msg }, { status: 500 });
  }
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-User-Uid',
    },
  });
}
