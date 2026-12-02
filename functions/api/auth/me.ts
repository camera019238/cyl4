function extractUidFromToken(request: Request, token: string): string {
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
  return 'usr_cf_active';
}

export async function onRequestGet(context: { request: Request }): Promise<Response> {
  const authHeader = context.request.headers.get('Authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (!token) {
    return Response.json({ error: 'No autenticado.' }, { status: 401 });
  }

  const uid = extractUidFromToken(context.request, token);
  return Response.json(
    {
      ok: true,
      profile: {
        uid,
        displayName: 'Concursante',
        email: '',
        avatarColor: 'cyan',
        provider: uid.startsWith('ggl_') ? 'google' : uid.startsWith('usr_qck_') ? 'quick' : 'email',
        totalPoints: 0,
        roundsPlayed: 0,
        gamesPlayed: 0,
        exactCifrasCount: 0,
        longestWord: '',
        multiplayerWins: 0,
      },
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-User-Uid',
    },
  });
}
