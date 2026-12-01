export async function onRequestGet(context: { request: Request }): Promise<Response> {
  const authHeader = context.request.headers.get('Authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (!token) {
    return Response.json({ error: 'No autenticado.' }, { status: 401 });
  }

  return Response.json(
    {
      ok: true,
      user: {
        uid: 'usr_cf_active',
        displayName: 'Concursante',
        email: 'concursante@cl.tv',
        avatarColor: 'cyan',
        provider: 'email',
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
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
