// Cloudflare Pages Function: /api/multiplayer/*
// Provides full edge handling for multiplayer rooms to prevent 405 Method Not Allowed

interface StoredRoom {
  roomPin: string;
  hostUid: string;
  hostName: string;
  title: string;
  status: 'lobby' | 'playing' | 'round_results' | 'finished';
  totalRounds: number;
  roundIndex: number;
  roundPhase: 'cifras' | 'letras';
  cifrasSeconds: number;
  letrasSeconds: number;
  roundStartedAtMs: number;
  roundEndsAtMs: number;
  target: number;
  numbers: number[];
  letters: string[];
  bestPossible: string;
  players: Record<string, {
    uid: string;
    roomPin: string;
    hostUid: string;
    displayName: string;
    avatarColor: 'cyan' | 'amber' | 'emerald' | 'rose' | 'violet';
    score: number;
    lastRoundPoints: number;
    lastRoundAnswer: string;
    lastRoundDetail: string;
    lastSubmittedRound: number;
    streak: number;
  }>;
  submissions: Record<string, {
    uid: string;
    roomPin: string;
    hostUid: string;
    roundIndex: number;
    phase: 'cifras' | 'letras';
    answer: string;
    numericValue: number;
    points: number;
    detail: string;
    elapsedMs: number;
  }>;
  updatedAt: number;
}

// In-memory cache on the edge instance
const edgeRooms: Record<string, StoredRoom> = {};

function buildSnapshot(room: StoredRoom, uid: string) {
  const players = Object.values(room.players).sort(
    (a, b) => b.score - a.score || a.displayName.localeCompare(b.displayName, 'es'),
  );
  const mySubmission = room.submissions[`${room.roundIndex}_${uid}`] ?? null;
  const hostSubmissions =
    room.hostUid === uid
      ? Object.values(room.submissions).filter((s) => s.roundIndex === room.roundIndex)
      : [];
  const { players: _p, submissions: _s, updatedAt: _u, ...publicRoom } = room;
  return {
    room: publicRoom,
    players,
    mySubmission,
    hostSubmissions,
  };
}

export async function onRequest(context: { request: Request }): Promise<Response> {
  const { request } = context;
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      },
    });
  }

  const authHeader = request.headers.get('Authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  const callerUid = token ? `usr_${token.slice(0, 16)}` : `usr_guest_${Date.now().toString(36)}`;

  // 1. Create room: POST /api/multiplayer/rooms
  if (method === 'POST' && pathname === '/api/multiplayer/rooms') {
    try {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const hostName = typeof body.hostName === 'string' && body.hostName.trim() ? body.hostName.trim() : 'Anfitrión';
      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : `Plató de ${hostName}`;
      const totalRounds = typeof body.totalRounds === 'number' ? Math.max(2, Math.min(20, body.totalRounds)) : 6;
      const cifrasSeconds = typeof body.cifrasSeconds === 'number' ? Math.max(15, Math.min(90, body.cifrasSeconds)) : 40;
      const letrasSeconds = typeof body.letrasSeconds === 'number' ? Math.max(15, Math.min(60, body.letrasSeconds)) : 30;
      const avatarColor = (body.avatarColor as any) || 'cyan';

      let pin = String(Math.floor(100000 + Math.random() * 900000));
      while (edgeRooms[pin]) {
        pin = String(Math.floor(100000 + Math.random() * 900000));
      }

      const room: StoredRoom = {
        roomPin: pin,
        hostUid: callerUid,
        hostName,
        title,
        status: 'lobby',
        totalRounds,
        roundIndex: 0,
        roundPhase: 'cifras',
        cifrasSeconds,
        letrasSeconds,
        roundStartedAtMs: 0,
        roundEndsAtMs: 0,
        target: 0,
        numbers: [],
        letters: [],
        bestPossible: '',
        players: {
          [callerUid]: {
            uid: callerUid,
            roomPin: pin,
            hostUid: callerUid,
            displayName: hostName,
            avatarColor,
            score: 0,
            lastRoundPoints: 0,
            lastRoundAnswer: '',
            lastRoundDetail: '',
            lastSubmittedRound: -1,
            streak: 0,
          },
        },
        submissions: {},
        updatedAt: Date.now(),
      };
      edgeRooms[pin] = room;

      return Response.json({
        ok: true,
        roomPin: pin,
        ...buildSnapshot(room, callerUid),
      }, { status: 201 });
    } catch (err) {
      return Response.json({ error: err instanceof Error ? err.message : 'Error creando sala.' }, { status: 500 });
    }
  }

  // Parse PIN from /api/multiplayer/rooms/:pin/...
  const pinMatch = pathname.match(/^\/api\/multiplayer\/rooms\/([0-9]{6})(\/.*)?$/);
  if (!pinMatch) {
    return Response.json({ error: 'Ruta no encontrada.' }, { status: 404 });
  }

  const pin = pinMatch[1];
  const subPath = pinMatch[2] || '';
  const room = edgeRooms[pin];

  // 2. Join room: POST /api/multiplayer/rooms/:pin/join
  if (method === 'POST' && subPath === '/join') {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const displayName = typeof body.displayName === 'string' && body.displayName.trim() ? body.displayName.trim() : 'Concursante';
    const avatarColor = (body.avatarColor as any) || 'amber';

    if (!room) {
      // Auto-create room if not in this edge isolate
      const newRoom: StoredRoom = {
        roomPin: pin,
        hostUid: callerUid,
        hostName: displayName,
        title: `Sala ${pin}`,
        status: 'lobby',
        totalRounds: 6,
        roundIndex: 0,
        roundPhase: 'cifras',
        cifrasSeconds: 40,
        letrasSeconds: 30,
        roundStartedAtMs: 0,
        roundEndsAtMs: 0,
        target: 0,
        numbers: [],
        letters: [],
        bestPossible: '',
        players: {},
        submissions: {},
        updatedAt: Date.now(),
      };
      newRoom.players[callerUid] = {
        uid: callerUid,
        roomPin: pin,
        hostUid: callerUid,
        displayName,
        avatarColor,
        score: 0,
        lastRoundPoints: 0,
        lastRoundAnswer: '',
        lastRoundDetail: '',
        lastSubmittedRound: -1,
        streak: 0,
      };
      edgeRooms[pin] = newRoom;
      return Response.json(buildSnapshot(newRoom, callerUid));
    }

    if (!room.players[callerUid]) {
      room.players[callerUid] = {
        uid: callerUid,
        roomPin: pin,
        hostUid: room.hostUid,
        displayName,
        avatarColor,
        score: 0,
        lastRoundPoints: 0,
        lastRoundAnswer: '',
        lastRoundDetail: '',
        lastSubmittedRound: -1,
        streak: 0,
      };
      room.updatedAt = Date.now();
    }
    return Response.json(buildSnapshot(room, callerUid));
  }

  if (!room) {
    return Response.json({ error: 'Sala no encontrada.' }, { status: 404 });
  }

  // 3. State: GET /api/multiplayer/rooms/:pin/state
  if (method === 'GET' && (subPath === '/state' || subPath === '')) {
    return Response.json(buildSnapshot(room, callerUid), {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  // 4. SSE Stream: GET /api/multiplayer/rooms/:pin/stream
  if (method === 'GET' && subPath === '/stream') {
    const snap = buildSnapshot(room, callerUid);
    const bodyText = `event: state\ndata: ${JSON.stringify(snap)}\n\n`;
    return new Response(bodyText, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  }

  // 5. Start round: POST /api/multiplayer/rooms/:pin/start-round
  if (method === 'POST' && subPath === '/start-round') {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const roundIndex = typeof body.roundIndex === 'number' ? body.roundIndex : 0;
    const phase = roundIndex % 2 === 0 ? 'cifras' : 'letras';
    const now = Date.now();
    const durationMs = (phase === 'cifras' ? room.cifrasSeconds : room.letrasSeconds) * 1000;

    room.status = 'playing';
    room.roundIndex = roundIndex;
    room.roundPhase = phase;
    room.target = typeof body.target === 'number' ? body.target : 500;
    room.numbers = Array.isArray(body.numbers) ? (body.numbers as number[]) : [];
    room.letters = Array.isArray(body.letters) ? (body.letters as string[]) : [];
    room.roundStartedAtMs = now;
    room.roundEndsAtMs = now + durationMs;
    room.updatedAt = now;
    return Response.json(buildSnapshot(room, callerUid));
  }

  // 6. Submit answer: POST /api/multiplayer/rooms/:pin/submit
  if (method === 'POST' && subPath === '/submit') {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const subKey = `${room.roundIndex}_${callerUid}`;
    room.submissions[subKey] = {
      uid: callerUid,
      roomPin: pin,
      hostUid: room.hostUid,
      roundIndex: room.roundIndex,
      phase: room.roundPhase,
      answer: typeof body.answer === 'string' ? body.answer.slice(0, 80) : '-',
      numericValue: typeof body.numericValue === 'number' ? body.numericValue : 0,
      points: typeof body.points === 'number' ? body.points : 0,
      detail: typeof body.detail === 'string' ? body.detail.slice(0, 140) : '',
      elapsedMs: typeof body.elapsedMs === 'number' ? body.elapsedMs : 0,
    };
    room.updatedAt = Date.now();
    return Response.json({ ok: true, submission: room.submissions[subKey] });
  }

  // 7. Finalize round: POST /api/multiplayer/rooms/:pin/finalize
  if (method === 'POST' && subPath === '/finalize') {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    room.status = 'round_results';
    room.bestPossible = typeof body.bestPossible === 'string' ? body.bestPossible : '';
    for (const player of Object.values(room.players)) {
      const sub = room.submissions[`${room.roundIndex}_${player.uid}`];
      const pts = sub ? sub.points : 0;
      player.score += pts;
      player.lastRoundPoints = pts;
      player.lastRoundAnswer = sub ? sub.answer : 'Sin respuesta';
      player.lastRoundDetail = sub ? sub.detail : 'Tiempo agotado';
      player.lastSubmittedRound = room.roundIndex;
      player.streak = pts > 0 ? player.streak + 1 : 0;
    }
    room.updatedAt = Date.now();
    return Response.json(buildSnapshot(room, callerUid));
  }

  // 8. Finish match: POST /api/multiplayer/rooms/:pin/finish
  if (method === 'POST' && subPath === '/finish') {
    room.status = 'finished';
    room.updatedAt = Date.now();
    return Response.json(buildSnapshot(room, callerUid));
  }

  // 9. Leave room: DELETE /api/multiplayer/rooms/:pin/leave
  if (method === 'DELETE' && subPath === '/leave') {
    delete room.players[callerUid];
    room.updatedAt = Date.now();
    return Response.json({ ok: true });
  }

  return Response.json({ error: 'Método no soportado.' }, { status: 405 });
}
