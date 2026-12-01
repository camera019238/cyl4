function getUtcDateKey(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function onRequestGet(): Promise<Response> {
  const dateKey = getUtcDateKey();
  return Response.json(
    {
      ok: true,
      dateKey,
      cifrasSeed: `cifras_${dateKey}`,
      letrasSeed: `letras_${dateKey}`,
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=300',
      },
    },
  );
}
