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
      return Response.json(
        { error: 'Escribe un nombre de al menos 2 caracteres.' },
        { status: 400 },
      );
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return Response.json(
        { error: 'Introduce un correo electrónico válido.' },
        { status: 400 },
      );
    }
    if (password.length < 6 || password.length > 128) {
      return Response.json(
        { error: 'La contraseña debe tener entre 6 y 128 caracteres.' },
        { status: 400 },
      );
    }

    const uid = `usr_cf_${crypto.randomUUID().slice(0, 12)}`;
    const avatarColor = pickAvatarColor(uid);
    const profile: CloudUserProfile = {
      uid,
      displayName,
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
      { status: 201, headers: { 'Cache-Control': 'no-store' } },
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
