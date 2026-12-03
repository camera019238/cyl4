export async function onRequestPost(): Promise<Response> {
  return Response.json(
    {
      error:
        'El acceso con correo requiere cuenta verificada mediante Firebase Authentication.',
    },
    { status: 403, headers: { 'Cache-Control': 'no-store' } },
  );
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
