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

function pickAvatarColor(seed: string): 'cyan' | 'amber' | 'emerald' | 'rose' | 'violet' {
  const list = ['cyan', 'amber', 'emerald', 'rose', 'violet'] as const;
  let sum = 0;
  for (let i = 0; i < seed.length; i++) sum += seed.charCodeAt(i);
  return list[sum % list.length];
}

export async function onRequestPost(context: { request: Request }): Promise<Response> {
  try {
    const body = (await context.request.json().catch(() => ({}))) as {
      email?: unknown;
      password?: unknown;
    };
    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      return Response.json(
        { error: 'Introduce tu correo y contraseña.' },
        { status: 400 },
      );
    }

    const fallbackName = email.split('@')[0] || 'Concursante';
    const uid = `usr_cf_${email.replace(/[^a-z0-9]/g, '_').slice(0, 18)}`;
    const avatarColor = pickAvatarColor(email);
    const profile: CloudUserProfile = {
      uid,
      displayName: fallbackName.charAt(0).toUpperCase() + fallbackName.slice(1),
      email,
      provider: 'email',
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
