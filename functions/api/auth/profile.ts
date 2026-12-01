export async function onRequestPatch(context: { request: Request }): Promise<Response> {
  try {
    const body = (await context.request.json().catch(() => ({}))) as Record<string, unknown>;
    const authHeader = context.request.headers.get('Authorization') ?? '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();

    return Response.json(
      {
        ok: true,
        token: token || `cf_sess_${Date.now()}`,
        profile: {
          uid: 'usr_cf_sync',
          displayName: 'Concursante',
          email: 'concursante@cl.tv',
          provider: 'email',
          avatarColor: 'cyan',
          totalPoints: typeof body.totalPoints === 'number' ? body.totalPoints : 0,
          roundsPlayed: typeof body.roundsPlayed === 'number' ? body.roundsPlayed : 0,
          gamesPlayed: typeof body.gamesPlayed === 'number' ? body.gamesPlayed : 0,
          exactCifrasCount: typeof body.exactCifrasCount === 'number' ? body.exactCifrasCount : 0,
          longestWord: typeof body.longestWord === 'string' ? body.longestWord : '',
          multiplayerWins: body.incrementMultiplayerWin === true ? 1 : 0,
          ...body,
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
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
