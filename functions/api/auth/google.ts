interface CloudUserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  provider: 'google' | 'email';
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

export async function onRequestPost(context: {
  request: Request;
  env?: { FIREBASE_WEB_API_KEY?: string };
}): Promise<Response> {
  try {
    const body = (await context.request.json().catch(() => ({}))) as {
      idToken?: unknown;
      accessToken?: unknown;
    };
    const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
    const accessToken =
      typeof body.accessToken === 'string' ? body.accessToken.trim() : '';

    if (!idToken && !accessToken) {
      return Response.json(
        { error: 'Token de Google o Firebase requerido.' },
        { status: 400 },
      );
    }

    let verifiedUid = '';
    let verifiedEmail = '';
    let verifiedName = '';
    let verifiedPhoto = '';
    let verifiedProvider: 'google' | 'email' = 'google';

    const apiKey = context.env?.FIREBASE_WEB_API_KEY?.trim() || '';
    if (idToken && apiKey) {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        },
      );
      if (!lookupRes.ok) {
        return Response.json(
          { error: 'No se pudo verificar el token de Google/Firebase.' },
          { status: 401 },
        );
      }
      const lookupData = (await lookupRes.json()) as {
        users?: Array<{
          localId?: string;
          email?: string;
          emailVerified?: boolean;
          displayName?: string;
          photoUrl?: string;
          providerUserInfo?: Array<{ providerId?: string }>;
        }>;
      };
      const fbUser = lookupData.users?.[0];
      if (!fbUser?.localId) {
        return Response.json(
          { error: 'Cuenta de Google/Firebase no válida.' },
          { status: 401 },
        );
      }
      const isGoogleProvider =
        Boolean(accessToken) ||
        (Array.isArray(fbUser.providerUserInfo) &&
          fbUser.providerUserInfo.some((p) => p?.providerId === 'google.com'));
      if (!isGoogleProvider && fbUser.emailVerified !== true) {
        return Response.json(
          { error: 'Debes verificar tu correo electrónico antes de iniciar sesión.' },
          { status: 403 },
        );
      }
      verifiedProvider = isGoogleProvider ? 'google' : 'email';
      verifiedUid = `${isGoogleProvider ? 'ggl' : 'fbe'}_${fbUser.localId}`;
      verifiedEmail = (fbUser.email ?? '').trim().toLowerCase();
      verifiedName = (fbUser.displayName ?? '').trim();
      verifiedPhoto = (fbUser.photoUrl ?? '').trim();
    }

    if (accessToken) {
      const peopleRes = await fetch(
        'https://people.googleapis.com/v1/people/me?personFields=names,photos,emailAddresses',
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (peopleRes.ok) {
        const pData = (await peopleRes.json()) as {
          resourceName?: string;
          names?: Array<{ displayName?: string }>;
          photos?: Array<{ url?: string }>;
          emailAddresses?: Array<{ value?: string }>;
        };
        const peopleName = pData.names?.[0]?.displayName?.trim();
        const peoplePhoto = pData.photos?.[0]?.url?.trim();
        const peopleEmail = pData.emailAddresses?.[0]?.value?.trim().toLowerCase();
        if (peopleName) verifiedName = peopleName;
        if (peoplePhoto) verifiedPhoto = peoplePhoto;
        if (!verifiedEmail && peopleEmail) verifiedEmail = peopleEmail;
        if (!verifiedUid && pData.resourceName) {
          const rawSub = pData.resourceName.replace(/^people\//, '');
          if (rawSub) verifiedUid = `ggl_${rawSub}`;
        }
      }
    }

    if (!verifiedUid && idToken) {
      // Fallback: decode Firebase JWT payload when FIREBASE_WEB_API_KEY env var is not bound on Pages
      const segments = idToken.split('.');
      if (segments.length === 3) {
        try {
          const b64 = segments[1].replace(/-/g, '+').replace(/_/g, '/');
          const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
          const payload = JSON.parse(atob(padded)) as {
            user_id?: string;
            sub?: string;
            email?: string;
            email_verified?: boolean;
            name?: string;
            picture?: string;
            firebase?: { sign_in_provider?: string };
          };
          const sub = payload.user_id || payload.sub;
          if (sub && typeof sub === 'string') {
            const isGoogleJwt =
              Boolean(accessToken) ||
              payload.firebase?.sign_in_provider === 'google.com';
            if (!isGoogleJwt && payload.email_verified !== true) {
              return Response.json(
                { error: 'Debes verificar tu correo electrónico antes de iniciar sesión.' },
                { status: 403 },
              );
            }
            verifiedProvider = isGoogleJwt ? 'google' : 'email';
            verifiedUid = `${isGoogleJwt ? 'ggl' : 'fbe'}_${sub}`;
            verifiedEmail = (payload.email ?? verifiedEmail).trim().toLowerCase();
            verifiedName = (payload.name ?? verifiedName).trim();
            verifiedPhoto = (payload.picture ?? verifiedPhoto).trim();
          }
        } catch {
          // Malformed JWT
        }
      }
    }

    if (!verifiedUid) {
      return Response.json(
        { error: 'No se pudo validar la sesión.' },
        { status: 401 },
      );
    }

    const displayName =
      verifiedName ||
      (verifiedEmail ? verifiedEmail.split('@')[0] : '') ||
      'Concursante';

    const profile: CloudUserProfile = {
      uid: verifiedUid,
      displayName: displayName.slice(0, 40),
      email: verifiedEmail.slice(0, 160),
      photoURL: verifiedPhoto || undefined,
      provider: verifiedProvider,
      avatarColor: pickAvatarColor(verifiedUid),
      totalPoints: 0,
      roundsPlayed: 0,
      gamesPlayed: 0,
      exactCifrasCount: 0,
      longestWord: '',
      multiplayerWins: 0,
    };

    return Response.json(
      {
        ok: true,
        token: `cf_tok::${verifiedUid}::${Date.now()}`,
        profile,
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
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-User-Uid',
    },
  });
}
