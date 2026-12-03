// Cloudflare Pages Function: /api/multiplayer/*
// Full multiplayer room handling: public directory, ready/team checks, kick,
// live chat, emoji/SFX reactions, +15s timer extensions, double final round, and rematch.

type AvatarColor = 'cyan' | 'amber' | 'emerald' | 'rose' | 'violet';
type MultiplayerFormatMode = 'alterno' | 'cifras' | 'letras';
type TeamId = 'A' | 'B';
type ReactionSoundCue = 'gong' | 'combo' | 'tile';

interface RoomChatMessage {
  id: string;
  uid: string;
  displayName: string;
  avatarColor: AvatarColor;
  text: string;
  timestampMs: number;
  system?: boolean;
}

interface RoomReaction {
  id: string;
  uid: string;
  displayName: string;
  emoji: string;
  soundCue?: ReactionSoundCue;
  timestampMs: number;
}

interface RoomRoundSummary {
  roundIndex: number;
  phase: 'cifras' | 'letras';
  challengeLabel: string;
  bestPossible: string;
  winnerName: string;
  winnerPoints: number;
  doubled: boolean;
}

interface StoredPlayer {
  uid: string;
  roomPin: string;
  hostUid: string;
  displayName: string;
  avatarColor: AvatarColor;
  score: number;
  lastRoundPoints: number;
  lastRoundAnswer: string;
  lastRoundDetail: string;
  lastSubmittedRound: number;
  streak: number;
  ready: boolean;
  team: TeamId;
  lastSeenAtMs: number;
  exactCount: number;
  bestWord: string;
}

interface StoredSubmission {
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
}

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
  isPublic: boolean;
  formatMode: MultiplayerFormatMode;
  teamMode: boolean;
  speedBonusEnabled: boolean;
  doubleFinalRound: boolean;
  extensionsUsed: number;
  chat: RoomChatMessage[];
  reactions: RoomReaction[];
  roundHistory: RoomRoundSummary[];
  players: Record<string, StoredPlayer>;
  submissions: Record<string, StoredSubmission>;
  updatedAt: number;
}

const VALID_COLORS = new Set<AvatarColor>(['cyan', 'amber', 'emerald', 'rose', 'violet']);
const ALLOWED_REACTION_EMOJIS = new Set(['👏', '🔥', '💡', '🔔', '🎉', '⚡', '🎯', '🏆', '😱', '🤯', '😂', '🥁']);
const edgeRooms: Record<string, StoredRoom> = {};

function normalizeSpanishWord(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[ÁÀÄÂ]/g, 'A')
    .replace(/[ÉÈËÊ]/g, 'E')
    .replace(/[ÍÌÏÎ]/g, 'I')
    .replace(/[ÓÒÖÔ]/g, 'O')
    .replace(/[ÚÙÜÛ]/g, 'U');
}

function resolvePhaseForMode(
  formatMode: MultiplayerFormatMode,
  roundIndex: number,
): 'cifras' | 'letras' {
  if (formatMode === 'cifras') return 'cifras';
  if (formatMode === 'letras') return 'letras';
  return roundIndex % 2 === 0 ? 'cifras' : 'letras';
}

function resolveCallerUid(request: Request, token: string): string {
  const hdrUid = request.headers.get('X-User-Uid')?.trim() ?? '';
  if (/^[a-zA-Z0-9_-]{3,80}$/.test(hdrUid)) {
    return hdrUid;
  }
  if (token.startsWith('cf_tok::')) {
    const parts = token.split('::');
    if (parts[1] && /^[a-zA-Z0-9_-]{3,80}$/.test(parts[1])) {
      return parts[1];
    }
  }
  if (token) {
    return `usr_${token.slice(0, 16)}`;
  }
  return '';
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function assignBalancedTeam(room: StoredRoom): TeamId {
  const players = Object.values(room.players);
  const countA = players.filter((p) => p.team !== 'B').length;
  const countB = players.filter((p) => p.team === 'B').length;
  return countA <= countB ? 'A' : 'B';
}

function appendSystemChat(room: StoredRoom, text: string): void {
  const now = Date.now();
  room.chat.push({
    id: `sys_${now}_${Math.random().toString(36).slice(2, 6)}`,
    uid: 'system',
    displayName: 'Plató TV',
    avatarColor: 'amber',
    text: text.slice(0, 160),
    timestampMs: now,
    system: true,
  });
  if (room.chat.length > 40) {
    room.chat = room.chat.slice(-40);
  }
}

function buildSnapshot(room: StoredRoom, uid: string) {
  const now = Date.now();
  const players = Object.values(room.players).sort(
    (a, b) =>
      b.score - a.score ||
      b.streak - a.streak ||
      a.displayName.localeCompare(b.displayName, 'es'),
  );
  const mySubmission = room.submissions[`${room.roundIndex}_${uid}`] ?? null;
  const roundSubs = Object.values(room.submissions).filter(
    (s) => s.roundIndex === room.roundIndex,
  );
  const hostSubmissions = room.hostUid === uid ? roundSubs : [];
  const answeredUids = roundSubs.map((s) => s.uid);
  const recentReactions = room.reactions.filter((r) => now - r.timestampMs < 20_000);
  const { players: _p, submissions: _s, updatedAt: _u, ...publicRoom } = room;
  return {
    serverNowMs: now,
    room: {
      ...publicRoom,
      reactions: recentReactions,
    },
    players,
    mySubmission,
    hostSubmissions,
    answeredUids,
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
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-User-Uid',
      },
    });
  }

  const authHeader = request.headers.get('Authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  const callerUid = resolveCallerUid(request, token);
  if (!callerUid) {
    return Response.json(
      { error: 'Sesión no autorizada o caducada.' },
      { status: 401 },
    );
  }

  // 0. Public rooms directory: GET /api/multiplayer/rooms
  if (method === 'GET' && pathname === '/api/multiplayer/rooms') {
    const cutoff = Date.now() - 1000 * 60 * 60 * 2;
    const rooms = Object.values(edgeRooms)
      .filter(
        (r) =>
          r.isPublic &&
          r.status !== 'finished' &&
          r.updatedAt >= cutoff &&
          Object.keys(r.players).length > 0,
      )
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 20)
      .map((r) => ({
        roomPin: r.roomPin,
        title: r.title,
        hostName: r.hostName,
        status: r.status,
        formatMode: r.formatMode,
        teamMode: r.teamMode,
        doubleFinalRound: r.doubleFinalRound,
        playerCount: Object.keys(r.players).length,
        roundIndex: r.roundIndex,
        totalRounds: r.totalRounds,
        updatedAt: r.updatedAt,
      }));
    return Response.json(
      { rooms, serverNowMs: Date.now() },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  // 1. Create room: POST /api/multiplayer/rooms
  if (method === 'POST' && pathname === '/api/multiplayer/rooms') {
    try {
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      const hostName =
        typeof body.hostName === 'string' && body.hostName.trim()
          ? body.hostName.trim().slice(0, 40)
          : 'Anfitrión';
      const title =
        typeof body.title === 'string' && body.title.trim()
          ? body.title.trim().slice(0, 60)
          : `Plató de ${hostName}`.slice(0, 60);
      const totalRounds = clampInt(body.totalRounds, 2, 16, 6);
      const cifrasSeconds = clampInt(body.cifrasSeconds, 15, 90, 40);
      const letrasSeconds = clampInt(body.letrasSeconds, 15, 90, 30);
      const avatarColor =
        typeof body.avatarColor === 'string' &&
        VALID_COLORS.has(body.avatarColor as AvatarColor)
          ? (body.avatarColor as AvatarColor)
          : 'cyan';
      const isPublic = body.isPublic !== false;
      const formatMode: MultiplayerFormatMode =
        body.formatMode === 'cifras' || body.formatMode === 'letras'
          ? body.formatMode
          : 'alterno';
      const teamMode = body.teamMode === true;
      const speedBonusEnabled = body.speedBonusEnabled !== false;
      const doubleFinalRound = body.doubleFinalRound === true;

      let pin = String(Math.floor(100000 + Math.random() * 900000));
      while (edgeRooms[pin]) {
        pin = String(Math.floor(100000 + Math.random() * 900000));
      }

      const now = Date.now();
      const room: StoredRoom = {
        roomPin: pin,
        hostUid: callerUid,
        hostName,
        title,
        status: 'lobby',
        totalRounds,
        roundIndex: 0,
        roundPhase: resolvePhaseForMode(formatMode, 0),
        cifrasSeconds,
        letrasSeconds,
        roundStartedAtMs: 0,
        roundEndsAtMs: 0,
        target: 0,
        numbers: [],
        letters: [],
        bestPossible: '',
        isPublic,
        formatMode,
        teamMode,
        speedBonusEnabled,
        doubleFinalRound,
        extensionsUsed: 0,
        chat: [],
        reactions: [],
        roundHistory: [],
        players: {
          [callerUid]: {
            uid: callerUid,
            roomPin: pin,
            hostUid: callerUid,
            displayName: hostName.slice(0, 32),
            avatarColor,
            score: 0,
            lastRoundPoints: 0,
            lastRoundAnswer: '',
            lastRoundDetail: '',
            lastSubmittedRound: -1,
            streak: 0,
            ready: true,
            team: 'A',
            lastSeenAtMs: now,
            exactCount: 0,
            bestWord: '',
          },
        },
        submissions: {},
        updatedAt: now,
      };
      appendSystemChat(room, `${hostName} ha abierto el plató (${pin}).`);
      edgeRooms[pin] = room;

      return Response.json(
        {
          ok: true,
          roomPin: pin,
          ...buildSnapshot(room, callerUid),
        },
        { status: 201 },
      );
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : 'Error creando sala.' },
        { status: 500 },
      );
    }
  }

  // Parse PIN from /api/multiplayer/rooms/:pin/...
  const pinMatch = pathname.match(
    /^\/api\/multiplayer\/rooms\/([0-9]{6})(\/.*)?$/,
  );
  if (!pinMatch) {
    return Response.json({ error: 'Ruta no encontrada.' }, { status: 404 });
  }

  const pin = pinMatch[1];
  const subPath = pinMatch[2] || '';
  const room = edgeRooms[pin];

  if (!room) {
    return Response.json(
      { error: `No existe ninguna sala activa con el PIN ${pin}.` },
      { status: 404 },
    );
  }

  // 2. Join room: POST /api/multiplayer/rooms/:pin/join
  if (method === 'POST' && subPath === '/join') {
    if (room.status === 'finished') {
      return Response.json(
        { error: 'Esta partida ya ha terminado.' },
        { status: 400 },
      );
    }
    const body = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const displayName =
      typeof body.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 32)
        : 'Concursante';
    const avatarColor =
      typeof body.avatarColor === 'string' &&
      VALID_COLORS.has(body.avatarColor as AvatarColor)
        ? (body.avatarColor as AvatarColor)
        : 'amber';

    const now = Date.now();
    const existing = room.players[callerUid];
    if (!existing) {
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
        ready: false,
        team: assignBalancedTeam(room),
        lastSeenAtMs: now,
        exactCount: 0,
        bestWord: '',
      };
      appendSystemChat(room, `${displayName} se ha unido al plató.`);
    } else {
      if (room.status === 'lobby') {
        existing.displayName = displayName;
        existing.avatarColor = avatarColor;
      }
      existing.lastSeenAtMs = now;
    }
    room.updatedAt = now;
    return Response.json(buildSnapshot(room, callerUid));
  }

  // 3. Leave room: DELETE /api/multiplayer/rooms/:pin/leave (guests only)
  if (method === 'DELETE' && subPath === '/leave') {
    if (room.hostUid === callerUid) {
      return Response.json(
        {
          error:
            'El anfitrión no puede abandonar una sala creada; debe cerrarla.',
        },
        { status: 403 },
      );
    }
    const p = room.players[callerUid];
    if (p) {
      delete room.players[callerUid];
      appendSystemChat(room, `${p.displayName} ha salido de la sala.`);
      room.updatedAt = Date.now();
    }
    return Response.json({ ok: true });
  }

  // 3b. Close room: DELETE /api/multiplayer/rooms/:pin (host only)
  if (method === 'DELETE' && (subPath === '' || subPath === '/close')) {
    if (room.hostUid !== callerUid) {
      return Response.json(
        { error: 'Solo el anfitrión puede cerrar esta sala.' },
        { status: 403 },
      );
    }
    delete edgeRooms[pin];
    return Response.json({ ok: true });
  }

  // 4. Kick player: DELETE /api/multiplayer/rooms/:pin/players/:targetUid
  const kickMatch = subPath.match(/^\/players\/([^/]+)$/);
  if (method === 'DELETE' && kickMatch) {
    if (room.hostUid !== callerUid) {
      return Response.json(
        { error: 'Solo el anfitrión puede expulsar concursantes.' },
        { status: 403 },
      );
    }
    const targetUid = decodeURIComponent(kickMatch[1]).trim();
    if (!targetUid || targetUid === room.hostUid) {
      return Response.json(
        { error: 'No puedes expulsar al anfitrión.' },
        { status: 400 },
      );
    }
    const target = room.players[targetUid];
    if (!target) {
      return Response.json(
        { error: 'Concursante no encontrado en la sala.' },
        { status: 404 },
      );
    }
    delete room.players[targetUid];
    appendSystemChat(room, `${target.displayName} ha sido retirado de la sala.`);
    room.updatedAt = Date.now();
    return Response.json(buildSnapshot(room, callerUid));
  }

  // 5. Ready / Team toggle: POST /api/multiplayer/rooms/:pin/ready
  if (method === 'POST' && subPath === '/ready') {
    const player = room.players[callerUid];
    if (!player) {
      return Response.json(
        { error: 'No perteneces a esta sala.' },
        { status: 403 },
      );
    }
    const body = (await request.json().catch(() => ({}))) as {
      ready?: unknown;
      team?: unknown;
    };
    if (typeof body.ready === 'boolean') {
      player.ready = body.ready;
    }
    if ((body.team === 'A' || body.team === 'B') && room.status === 'lobby') {
      player.team = body.team;
    }
    const now = Date.now();
    player.lastSeenAtMs = now;
    room.updatedAt = now;
    return Response.json(buildSnapshot(room, callerUid));
  }

  // 6. Chat message: POST /api/multiplayer/rooms/:pin/chat
  if (method === 'POST' && subPath === '/chat') {
    const player = room.players[callerUid];
    if (!player) {
      return Response.json(
        { error: 'No perteneces a esta sala.' },
        { status: 403 },
      );
    }
    const body = (await request.json().catch(() => ({}))) as { text?: unknown };
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 160) : '';
    if (!text) {
      return Response.json(
        { error: 'Escribe un mensaje antes de enviarlo.' },
        { status: 400 },
      );
    }
    const now = Date.now();
    room.chat.push({
      id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
      uid: player.uid,
      displayName: player.displayName,
      avatarColor: player.avatarColor,
      text,
      timestampMs: now,
    });
    if (room.chat.length > 40) {
      room.chat = room.chat.slice(-40);
    }
    player.lastSeenAtMs = now;
    room.updatedAt = now;
    return Response.json({ ok: true });
  }

  // 7. Reaction / SFX cue: POST /api/multiplayer/rooms/:pin/reaction
  if (method === 'POST' && subPath === '/reaction') {
    const player = room.players[callerUid];
    if (!player) {
      return Response.json(
        { error: 'No perteneces a esta sala.' },
        { status: 403 },
      );
    }
    const body = (await request.json().catch(() => ({}))) as {
      emoji?: unknown;
      soundCue?: unknown;
    };
    const emoji = typeof body.emoji === 'string' ? body.emoji.trim() : '';
    if (!ALLOWED_REACTION_EMOJIS.has(emoji)) {
      return Response.json({ error: 'Reacción no permitida.' }, { status: 400 });
    }
    const soundCue =
      body.soundCue === 'gong' || body.soundCue === 'combo' || body.soundCue === 'tile'
        ? body.soundCue
        : undefined;
    const now = Date.now();
    room.reactions.push({
      id: `rx_${now}_${Math.random().toString(36).slice(2, 6)}`,
      uid: player.uid,
      displayName: player.displayName,
      emoji,
      soundCue,
      timestampMs: now,
    });
    if (room.reactions.length > 18) {
      room.reactions = room.reactions.slice(-18);
    }
    player.lastSeenAtMs = now;
    room.updatedAt = now;
    return Response.json({ ok: true });
  }

  // 8. State: GET /api/multiplayer/rooms/:pin/state
  if (method === 'GET' && (subPath === '/state' || subPath === '')) {
    if (room.players[callerUid]) {
      room.players[callerUid].lastSeenAtMs = Date.now();
    }
    return Response.json(buildSnapshot(room, callerUid), {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  // 9. SSE Stream: GET /api/multiplayer/rooms/:pin/stream
  if (method === 'GET' && subPath === '/stream') {
    const snap = buildSnapshot(room, callerUid);
    const bodyText = `event: state\ndata: ${JSON.stringify(snap)}\n\n`;
    return new Response(bodyText, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  }

  // 10. Start round: POST /api/multiplayer/rooms/:pin/start-round
  if (method === 'POST' && subPath === '/start-round') {
    if (room.hostUid !== callerUid) {
      return Response.json(
        { error: 'Solo el anfitrión puede iniciar la ronda.' },
        { status: 403 },
      );
    }
    const body = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const roundIndex = clampInt(body.roundIndex, 0, room.totalRounds - 1, 0);
    const phase = resolvePhaseForMode(room.formatMode, roundIndex);
    const now = Date.now();
    const durationMs =
      (phase === 'cifras' ? room.cifrasSeconds : room.letrasSeconds) * 1000;

    room.status = 'playing';
    room.roundIndex = roundIndex;
    room.roundPhase = phase;
    room.target = phase === 'cifras' ? clampInt(body.target, 101, 1999, 500) : 0;
    room.numbers =
      phase === 'cifras' && Array.isArray(body.numbers)
        ? (body.numbers as number[]).slice(0, 6)
        : [];
    room.letters =
      phase === 'letras' && Array.isArray(body.letters)
        ? (body.letters as string[])
            .filter((l): l is string => typeof l === 'string')
            .map((l) => normalizeSpanishWord(l))
            .filter((l) => /^[A-ZÑ]$/.test(l))
            .slice(0, 10)
        : [];
    room.bestPossible = '';
    room.extensionsUsed = 0;
    room.roundStartedAtMs = now;
    room.roundEndsAtMs = now + durationMs;
    room.updatedAt = now;
    return Response.json(buildSnapshot(room, callerUid));
  }

  // 11. Extend timer (+15s): POST /api/multiplayer/rooms/:pin/timer
  if (method === 'POST' && subPath === '/timer') {
    if (room.hostUid !== callerUid) {
      return Response.json(
        { error: 'Solo el anfitrión puede ajustar el reloj.' },
        { status: 403 },
      );
    }
    if (room.status !== 'playing') {
      return Response.json(
        { error: 'Solo se puede ajustar el reloj durante una ronda activa.' },
        { status: 400 },
      );
    }
    if (room.extensionsUsed >= 2) {
      return Response.json(
        { error: 'Límite de prórrogas alcanzado en esta ronda.' },
        { status: 400 },
      );
    }
    room.extensionsUsed += 1;
    room.roundEndsAtMs = Math.max(Date.now(), room.roundEndsAtMs) + 15_000;
    room.updatedAt = Date.now();
    appendSystemChat(room, '⏱️ El anfitrión ha añadido +15s al reloj.');
    return Response.json(buildSnapshot(room, callerUid));
  }

  // 12. Submit answer: POST /api/multiplayer/rooms/:pin/submit
  if (method === 'POST' && subPath === '/submit') {
    const player = room.players[callerUid];
    if (!player) {
      return Response.json(
        { error: 'No perteneces a esta sala.' },
        { status: 403 },
      );
    }
    const body = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const roundIndex = clampInt(
      body.roundIndex,
      0,
      room.totalRounds - 1,
      room.roundIndex,
    );
    if (roundIndex !== room.roundIndex || room.status !== 'playing') {
      return Response.json(
        { error: 'La ronda ya ha avanzado o terminado.' },
        { status: 409 },
      );
    }

    const now = Date.now();
    const subKey = `${roundIndex}_${callerUid}`;
    room.submissions[subKey] = {
      uid: callerUid,
      roomPin: pin,
      hostUid: room.hostUid,
      roundIndex,
      phase: room.roundPhase,
      answer:
        typeof body.answer === 'string' && body.answer.trim()
          ? body.answer.trim().slice(0, 80)
          : '-',
      numericValue: clampInt(body.numericValue, 0, 1000000000, 0),
      points: clampInt(body.points, 0, 20, 0),
      detail:
        typeof body.detail === 'string' && body.detail.trim()
          ? body.detail.trim().slice(0, 140)
          : 'Respuesta registrada',
      elapsedMs: clampInt(body.elapsedMs, 0, 300000, 0),
    };
    player.lastSeenAtMs = now;
    room.updatedAt = now;
    return Response.json({ ok: true, submission: room.submissions[subKey] });
  }

  // 13. Finalize round: POST /api/multiplayer/rooms/:pin/finalize
  if (method === 'POST' && subPath === '/finalize') {
    if (room.hostUid !== callerUid) {
      return Response.json(
        { error: 'Solo el anfitrión puede cerrar la ronda.' },
        { status: 403 },
      );
    }
    if (room.status !== 'playing') {
      return Response.json(buildSnapshot(room, callerUid));
    }

    const body = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const speedBonusEnabled =
      typeof body.speedBonusEnabled === 'boolean'
        ? body.speedBonusEnabled
        : room.speedBonusEnabled;
    const isDoubled =
      room.doubleFinalRound && room.roundIndex >= room.totalRounds - 1;
    const multiplier = isDoubled ? 2 : 1;
    const durationMs = Math.max(
      1000,
      (room.roundPhase === 'cifras' ? room.cifrasSeconds : room.letrasSeconds) *
        1000,
    );

    room.status = 'round_results';
    room.bestPossible =
      typeof body.bestPossible === 'string' && body.bestPossible.trim()
        ? body.bestPossible.trim().slice(0, 140)
        : 'Sin solución óptima';

    let roundWinnerName = 'Nadie';
    let roundWinnerPoints = 0;

    for (const player of Object.values(room.players)) {
      const sub = room.submissions[`${room.roundIndex}_${player.uid}`];
      let earned = 0;
      let answer = 'Sin respuesta';
      let detail = 'Tiempo agotado';

      if (sub) {
        answer = sub.answer.slice(0, 80);
        detail = sub.detail.slice(0, 140);
        if (sub.points > 0) {
          const timeRatio = Math.max(0, 1 - sub.elapsedMs / durationMs);
          const speedBonus = speedBonusEnabled ? Math.round(timeRatio * 5) : 0;
          const rawTotal = clampInt(sub.points + speedBonus, 0, 30, sub.points);
          earned = rawTotal * multiplier;
          if (speedBonus > 0) {
            detail = `${detail} · +${speedBonus} rapidez`;
          }
          if (isDoubled) {
            detail = `${detail} · ×2 Final`;
          }
          detail = detail.slice(0, 140);

          if (room.roundPhase === 'cifras' && sub.points >= 10) {
            player.exactCount += 1;
          } else if (room.roundPhase === 'letras') {
            const cleanWord = normalizeSpanishWord(sub.answer).replace(
              /[^A-ZÑ]/g,
              '',
            );
            if (cleanWord.length > player.bestWord.length) {
              player.bestWord = cleanWord.slice(0, 24);
            }
            if (cleanWord.length >= 8) {
              player.exactCount += 1;
            }
          }
        }
      }

      player.score += earned;
      player.lastRoundPoints = earned;
      player.lastRoundAnswer = answer;
      player.lastRoundDetail = detail;
      player.lastSubmittedRound = room.roundIndex;
      player.streak = earned > 0 ? player.streak + 1 : 0;
      if (earned > roundWinnerPoints) {
        roundWinnerPoints = earned;
        roundWinnerName = player.displayName;
      }
    }

    room.roundHistory.push({
      roundIndex: room.roundIndex,
      phase: room.roundPhase,
      challengeLabel:
        room.roundPhase === 'cifras'
          ? `Objetivo ${room.target}`
          : room.letters.join(' '),
      bestPossible: room.bestPossible,
      winnerName: roundWinnerName,
      winnerPoints: roundWinnerPoints,
      doubled: isDoubled,
    });

    room.updatedAt = Date.now();
    return Response.json(buildSnapshot(room, callerUid));
  }

  // 14. Finish match: POST /api/multiplayer/rooms/:pin/finish
  if (method === 'POST' && subPath === '/finish') {
    if (room.hostUid !== callerUid) {
      return Response.json(
        { error: 'Solo el anfitrión puede finalizar la partida.' },
        { status: 403 },
      );
    }
    room.status = 'finished';
    room.updatedAt = Date.now();
    return Response.json(buildSnapshot(room, callerUid));
  }

  // 15. Rematch: POST /api/multiplayer/rooms/:pin/rematch
  if (method === 'POST' && subPath === '/rematch') {
    if (room.hostUid !== callerUid) {
      return Response.json(
        { error: 'Solo el anfitrión puede abrir la revancha.' },
        { status: 403 },
      );
    }
    const now = Date.now();
    room.status = 'lobby';
    room.roundIndex = 0;
    room.roundPhase = resolvePhaseForMode(room.formatMode, 0);
    room.roundStartedAtMs = 0;
    room.roundEndsAtMs = 0;
    room.target = 0;
    room.numbers = [];
    room.letters = [];
    room.bestPossible = '';
    room.extensionsUsed = 0;
    room.submissions = {};
    room.roundHistory = [];

    for (const p of Object.values(room.players)) {
      p.score = 0;
      p.lastRoundPoints = 0;
      p.lastRoundAnswer = '';
      p.lastRoundDetail = '';
      p.lastSubmittedRound = -1;
      p.streak = 0;
      p.exactCount = 0;
      p.bestWord = '';
      p.ready = p.uid === room.hostUid;
    }

    appendSystemChat(
      room,
      '🔄 ¡El anfitrión ha abierto una revancha en la misma sala!',
    );
    room.updatedAt = now;
    return Response.json(buildSnapshot(room, callerUid));
  }

  return Response.json({ error: 'Método no soportado.' }, { status: 405 });
}
