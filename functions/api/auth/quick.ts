interface CloudUserProfile {
  uid: string;
  displayName: string;
  email: string;
  provider: 'email' | 'quick';
  avatarColor: 'cyan' | 'amber' | 'emerald' | 'rose' | 'violet';
  totalPoints: number;
  roundsPlayed: number;
  gamesPlayed: number;
  exactCifrasCount: number;
  longestWord: string;
  multiplayerWins: number;
}

const ALLOWED_COLORS = ['cyan', 'amber', 'emerald', 'rose', 'violet'] as const;

export async function onRequestPost(context: { request: Request }): Promise<Response> {
  try {
    const body = (await context.request.json().catch(() => ({}))) as {
      displayName?: unknown;
      avatarColor?: unknown;
    };
    const displayName =
      typeof body.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 32)
        : `Invitado #${Math.floor(1000 + Math.random() * 9000)}`;

    const avatarColor =
      typeof body.avatarColor === 'string' &&
      ALLOWED_COLORS.includes(body.avatarColor as (typeof ALLOWED_COLORS)[number])
        ? (body.avatarColor as (typeof ALLOWED_COLORS)[number])
        : 'cyan';

    const uid = `usr_qck_${crypto.randomUUID().slice(0, 10)}`;
    const profile: CloudUserProfile = {
      uid,
      displayName,
      email: `${displayName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'invitado'}@invitado.local`,
      provider: 'quick',
      avatarColor,
      totalPoints: 0,
      roundsPlayed: 0,
      gamesPlayed: 0,
      exactCifrasCount: 0,
      longestWord: '',
      multiplayerWins: 0,
    };

    const token = `cf_tok::${uid}::${Date.now()}`;
    return Response.json(
      { ok: true, token, profile },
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
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-User-Uid',
    },
  });
}
