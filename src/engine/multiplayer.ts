import { type AvatarColor, getSessionBearerToken } from '../contexts/AuthContext';
import { generateCifrasRound, solveCifras } from './cifras';
import { dictionaryEngine } from './dictionary';
import type { GamePhase } from './storage';

export type RoomStatus = 'lobby' | 'playing' | 'round_results' | 'finished';

export interface MultiplayerRoom {
  roomPin: string;
  hostUid: string;
  hostName: string;
  title: string;
  status: RoomStatus;
  totalRounds: number;
  roundIndex: number;
  roundPhase: GamePhase;
  cifrasSeconds: number;
  letrasSeconds: number;
  roundStartedAtMs: number;
  roundEndsAtMs: number;
  target: number;
  numbers: number[];
  letters: string[];
  bestPossible: string;
}

export interface RoomPlayer {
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
}

export interface RoomSubmission {
  uid: string;
  roomPin: string;
  hostUid: string;
  roundIndex: number;
  phase: GamePhase;
  answer: string;
  numericValue: number;
  points: number;
  detail: string;
  elapsedMs: number;
}

interface RoomSnapshotPayload {
  room: MultiplayerRoom;
  players: RoomPlayer[];
  mySubmission: RoomSubmission | null;
  hostSubmissions: RoomSubmission[];
}

// Local storage & BroadcastChannel fallback when running on static hosting or offline
interface LocalMultiplayerData {
  room: MultiplayerRoom;
  players: RoomPlayer[];
  submissions: Record<string, RoomSubmission>;
}

const LOCAL_MP_PREFIX = 'cyl_mp_room_';
const localBcs = new Map<string, BroadcastChannel>();

function getLocalRoomData(pin: string): LocalMultiplayerData | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_MP_PREFIX}${pin}`);
    return raw ? (JSON.parse(raw) as LocalMultiplayerData) : null;
  } catch {
    return null;
  }
}

function saveLocalRoomData(pin: string, data: LocalMultiplayerData): void {
  try {
    localStorage.setItem(`${LOCAL_MP_PREFIX}${pin}`, JSON.stringify(data));
  } catch {
    // Ignore storage limits
  }
  broadcastLocalRoomSync(pin, data);
}

function getBroadcastChannel(pin: string): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  let bc = localBcs.get(pin);
  if (!bc) {
    try {
      bc = new BroadcastChannel(`cyl_mp_bc_${pin}`);
      localBcs.set(pin, bc);
    } catch {
      return null;
    }
  }
  return bc;
}

function buildLocalSnapshot(data: LocalMultiplayerData, uid: string): RoomSnapshotPayload {
  const isHost = data.room.hostUid === uid || data.players.some((p) => p.hostUid === uid);
  const hostSubs = isHost
    ? Object.values(data.submissions).filter((s) => s.roundIndex === data.room.roundIndex)
    : [];
  const mySub = data.submissions[`${data.room.roundIndex}_${uid}`] ?? null;
  return {
    room: data.room,
    players: data.players,
    mySubmission: mySub,
    hostSubmissions: hostSubs,
  };
}

function broadcastLocalRoomSync(pin: string, data: LocalMultiplayerData): void {
  const bc = getBroadcastChannel(pin);
  if (bc) {
    try {
      bc.postMessage({ type: 'sync', pin, data });
    } catch {
      // Ignore broadcast errors
    }
  }
  const channel = activeChannels.get(pin);
  if (channel) {
    const myUid = getSessionBearerToken() ? `usr_${getSessionBearerToken()?.slice(0, 16)}` : 'anon';
    notifyChannel(channel, buildLocalSnapshot(data, myUid));
  }
}

async function mpFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getSessionBearerToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Error multijugador (${res.status})`);
  }
  return data;
}

// Multiplexed SSE connection per room PIN so multiple React subscriptions share 1 stream
interface RoomStreamChannel {
  roomPin: string;
  latest: RoomSnapshotPayload | null;
  listeners: Set<(snap: RoomSnapshotPayload) => void>;
  abortCtrl: AbortController;
  pollTimer: number | null;
  closed: boolean;
}

const activeChannels = new Map<string, RoomStreamChannel>();

function notifyChannel(channel: RoomStreamChannel, snap: RoomSnapshotPayload): void {
  channel.latest = snap;
  for (const fn of channel.listeners) {
    fn(snap);
  }
}

function getOrStartChannel(roomPin: string): RoomStreamChannel {
  const existing = activeChannels.get(roomPin);
  if (existing && !existing.closed) {
    return existing;
  }

  const channel: RoomStreamChannel = {
    roomPin,
    latest: null,
    listeners: new Set(),
    abortCtrl: new AbortController(),
    pollTimer: null,
    closed: false,
  };
  activeChannels.set(roomPin, channel);

  // Listen to local BroadcastChannel for tab-to-tab multiplayer
  const bc = getBroadcastChannel(roomPin);
  if (bc) {
    bc.onmessage = (e) => {
      if (e.data && e.data.pin === roomPin && e.data.data) {
        const myUid = getSessionBearerToken() ? `usr_${getSessionBearerToken()?.slice(0, 16)}` : 'anon';
        notifyChannel(channel, buildLocalSnapshot(e.data.data, myUid));
      }
    };
  }

  const connectStream = async () => {
    while (!channel.closed) {
      const token = getSessionBearerToken();
      if (!token) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
      try {
        const res = await fetch(`/api/multiplayer/rooms/${roomPin}/stream`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: channel.abortCtrl.signal,
        });
        if (!res.ok || !res.body) {
          throw new Error(`HTTP ${res.status}`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!channel.closed) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            const lines = frame.split('\n');
            for (const line of lines) {
              if (line.startsWith('data:')) {
                const jsonStr = line.slice(5).trim();
                if (!jsonStr) continue;
                try {
                  const snap = JSON.parse(jsonStr) as RoomSnapshotPayload;
                  notifyChannel(channel, snap);
                } catch {
                  // Ignore malformed SSE chunk
                }
              }
            }
          }
        }
      } catch {
        // Reconnect cleanly unless unsubscribed
      }
      if (!channel.closed) {
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  };

  // Initial immediate snapshot fetch + keepalive fallback poll every 3s
  const fetchSnapshot = async () => {
    if (channel.closed) return;
    try {
      const snap = await mpFetch<RoomSnapshotPayload>(
        `/api/multiplayer/rooms/${roomPin}/state`,
      );
      notifyChannel(channel, snap);
    } catch {
      // Local storage fallback for static hosting
      const local = getLocalRoomData(roomPin);
      if (local) {
        const myUid = getSessionBearerToken() ? `usr_${getSessionBearerToken()?.slice(0, 16)}` : 'anon';
        notifyChannel(channel, buildLocalSnapshot(local, myUid));
      }
    }
  };

  void fetchSnapshot();
  void connectStream();
  channel.pollTimer = window.setInterval(() => {
    void fetchSnapshot();
  }, 3000);

  return channel;
}

function addChannelListener(
  roomPin: string,
  listener: (snap: RoomSnapshotPayload) => void,
): () => void {
  const channel = getOrStartChannel(roomPin);
  channel.listeners.add(listener);
  if (channel.latest) {
    listener(channel.latest);
  }
  return () => {
    channel.listeners.delete(listener);
    if (channel.listeners.size === 0) {
      channel.closed = true;
      channel.abortCtrl.abort();
      if (channel.pollTimer !== null) {
        window.clearInterval(channel.pollTimer);
      }
      activeChannels.delete(roomPin);
    }
  };
}

export async function createMultiplayerRoom(params: {
  hostUid: string;
  hostName: string;
  title: string;
  totalRounds: number;
  cifrasSeconds: number;
  letrasSeconds: number;
  avatarColor: AvatarColor;
}): Promise<string> {
  try {
    const res = await mpFetch<{ roomPin: string } & RoomSnapshotPayload>(
      '/api/multiplayer/rooms',
      {
        method: 'POST',
        body: JSON.stringify({
          hostName: params.hostName,
          title: params.title,
          totalRounds: params.totalRounds,
          cifrasSeconds: params.cifrasSeconds,
          letrasSeconds: params.letrasSeconds,
          avatarColor: params.avatarColor,
        }),
      },
    );
    return res.roomPin;
  } catch {
    // 405 Method Not Allowed / Static deploy fallback
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    const room: MultiplayerRoom = {
      roomPin: pin,
      hostUid: params.hostUid,
      hostName: params.hostName,
      title: params.title || `Plató de ${params.hostName}`,
      status: 'lobby',
      totalRounds: params.totalRounds,
      roundIndex: 0,
      roundPhase: 'cifras',
      cifrasSeconds: params.cifrasSeconds,
      letrasSeconds: params.letrasSeconds,
      roundStartedAtMs: 0,
      roundEndsAtMs: 0,
      target: 0,
      numbers: [],
      letters: [],
      bestPossible: '',
    };
    const player: RoomPlayer = {
      uid: params.hostUid,
      roomPin: pin,
      hostUid: params.hostUid,
      displayName: params.hostName,
      avatarColor: params.avatarColor,
      score: 0,
      lastRoundPoints: 0,
      lastRoundAnswer: '',
      lastRoundDetail: '',
      lastSubmittedRound: -1,
      streak: 0,
    };
    saveLocalRoomData(pin, { room, players: [player], submissions: {} });
    return pin;
  }
}

export async function joinMultiplayerRoom(params: {
  roomPin: string;
  uid: string;
  displayName: string;
  avatarColor: AvatarColor;
}): Promise<MultiplayerRoom> {
  const pin = params.roomPin.replace(/\D/g, '').slice(0, 6);
  if (!/^[0-9]{6}$/.test(pin)) {
    throw new Error('El PIN de sala debe tener 6 dígitos.');
  }
  try {
    const snap = await mpFetch<RoomSnapshotPayload>(
      `/api/multiplayer/rooms/${pin}/join`,
      {
        method: 'POST',
        body: JSON.stringify({
          displayName: params.displayName,
          avatarColor: params.avatarColor,
        }),
      },
    );
    return snap.room;
  } catch {
    // Local / static fallback
    let localData = getLocalRoomData(pin);
    if (!localData) {
      const room: MultiplayerRoom = {
        roomPin: pin,
        hostUid: params.uid,
        hostName: params.displayName,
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
      };
      localData = { room, players: [], submissions: {} };
    }
    const exists = localData.players.find((p) => p.uid === params.uid);
    if (!exists) {
      localData.players.push({
        uid: params.uid,
        roomPin: pin,
        hostUid: localData.room.hostUid,
        displayName: params.displayName,
        avatarColor: params.avatarColor,
        score: 0,
        lastRoundPoints: 0,
        lastRoundAnswer: '',
        lastRoundDetail: '',
        lastSubmittedRound: -1,
        streak: 0,
      });
      saveLocalRoomData(pin, localData);
    }
    return localData.room;
  }
}

export async function leaveMultiplayerRoom(
  roomPin: string,
  uid: string,
): Promise<void> {
  const pin = roomPin.replace(/\D/g, '').slice(0, 6);
  if (!pin) return;
  try {
    await mpFetch(`/api/multiplayer/rooms/${pin}/leave`, { method: 'DELETE' });
  } catch {
    const local = getLocalRoomData(pin);
    if (local) {
      local.players = local.players.filter((p) => p.uid !== uid);
      saveLocalRoomData(pin, local);
    }
  }
}

export async function startNextRoomRound(
  room: MultiplayerRoom,
  nextRoundIndex: number,
): Promise<void> {
  const phase: GamePhase = nextRoundIndex % 2 === 0 ? 'cifras' : 'letras';
  let target = 0;
  let numbers: number[] = [];
  let letters: string[] = [];

  if (phase === 'cifras') {
    const round = generateCifrasRound({ largeCount: -1 });
    target = round.target;
    numbers = round.numbers;
  } else {
    await dictionaryEngine.ensureLoaded();
    letters = dictionaryEngine.generateLetrasRack(4);
  }

  try {
    await mpFetch(`/api/multiplayer/rooms/${room.roomPin}/start-round`, {
      method: 'POST',
      body: JSON.stringify({
        roundIndex: nextRoundIndex,
        target,
        numbers,
        letters,
      }),
    });
  } catch {
    const local = getLocalRoomData(room.roomPin);
    if (local) {
      const now = Date.now();
      const dur = (phase === 'cifras' ? local.room.cifrasSeconds : local.room.letrasSeconds) * 1000;
      local.room.status = 'playing';
      local.room.roundIndex = nextRoundIndex;
      local.room.roundPhase = phase;
      local.room.target = target;
      local.room.numbers = numbers;
      local.room.letters = letters;
      local.room.roundStartedAtMs = now;
      local.room.roundEndsAtMs = now + dur;
      saveLocalRoomData(room.roomPin, local);
    }
  }
}

export async function submitPlayerAnswer(params: {
  room: MultiplayerRoom;
  uid: string;
  answer: string;
  numericValue: number;
  points: number;
  detail: string;
  elapsedMs: number;
}): Promise<void> {
  try {
    await mpFetch(`/api/multiplayer/rooms/${params.room.roomPin}/submit`, {
      method: 'POST',
      body: JSON.stringify({
        roundIndex: params.room.roundIndex,
        phase: params.room.roundPhase,
        answer: params.answer,
        numericValue: params.numericValue,
        points: params.points,
        detail: params.detail,
        elapsedMs: params.elapsedMs,
      }),
    });
  } catch {
    const local = getLocalRoomData(params.room.roomPin);
    if (local) {
      const subKey = `${params.room.roundIndex}_${params.uid}`;
      local.submissions[subKey] = {
        uid: params.uid,
        roomPin: params.room.roomPin,
        hostUid: params.room.hostUid,
        roundIndex: params.room.roundIndex,
        phase: params.room.roundPhase,
        answer: params.answer,
        numericValue: params.numericValue,
        points: params.points,
        detail: params.detail,
        elapsedMs: params.elapsedMs,
      };
      saveLocalRoomData(params.room.roomPin, local);
    }
  }
}

export async function finalizeRoomRound(
  room: MultiplayerRoom,
  _players: RoomPlayer[],
  submissions: RoomSubmission[],
  speedBonusEnabled = true,
): Promise<void> {
  let bestPossible = '';
  if (room.roundPhase === 'cifras') {
    const sol = solveCifras(room.numbers, room.target);
    bestPossible = sol.expression.slice(0, 140);
  } else {
    await dictionaryEngine.ensureLoaded();
    const matches = dictionaryEngine.findValidWordsForRack(room.letters, 5);
    if (matches.length > 0) {
      bestPossible = `${matches[0].word} (${matches[0].length} letras)`.slice(
        0,
        140,
      );
    } else {
      const validSubs = submissions
        .filter((s) => s.points > 0 && s.answer !== '-')
        .sort((a, b) => b.points - a.points);
      bestPossible =
        validSubs.length > 0
          ? `${validSubs[0].answer} (${validSubs[0].points} letras)`.slice(0, 140)
          : 'Sin solución óptima';
    }
  }

  try {
    await mpFetch(`/api/multiplayer/rooms/${room.roomPin}/finalize`, {
      method: 'POST',
      body: JSON.stringify({
        bestPossible,
        speedBonusEnabled,
      }),
    });
  } catch {
    const local = getLocalRoomData(room.roomPin);
    if (local) {
      local.room.status = 'round_results';
      local.room.bestPossible = bestPossible;
      for (const p of local.players) {
        const sub = local.submissions[`${local.room.roundIndex}_${p.uid}`];
        const earned = sub ? sub.points : 0;
        p.score += earned;
        p.lastRoundPoints = earned;
        p.lastRoundAnswer = sub ? sub.answer : 'Sin respuesta';
        p.lastRoundDetail = sub ? sub.detail : 'Tiempo agotado';
        p.lastSubmittedRound = local.room.roundIndex;
        p.streak = earned > 0 ? p.streak + 1 : 0;
      }
      saveLocalRoomData(room.roomPin, local);
    }
  }
}

export async function finishMultiplayerMatch(roomPin: string): Promise<void> {
  try {
    await mpFetch(`/api/multiplayer/rooms/${roomPin}/finish`, {
      method: 'POST',
    });
  } catch {
    const local = getLocalRoomData(roomPin);
    if (local) {
      local.room.status = 'finished';
      saveLocalRoomData(roomPin, local);
    }
  }
}

export function subscribeToRoom(
  roomPin: string,
  onRoom: (room: MultiplayerRoom | null) => void,
): () => void {
  return addChannelListener(roomPin, (snap) => {
    onRoom(snap.room);
  });
}

export function subscribeToRoomPlayers(
  roomPin: string,
  onPlayers: (players: RoomPlayer[]) => void,
): () => void {
  return addChannelListener(roomPin, (snap) => {
    onPlayers(snap.players);
  });
}

export function subscribeToRoomSubmissionsForHost(
  roomPin: string,
  _hostUid: string,
  roundIndex: number,
  onSubs: (subs: RoomSubmission[]) => void,
): () => void {
  return addChannelListener(roomPin, (snap) => {
    onSubs(snap.hostSubmissions.filter((s) => s.roundIndex === roundIndex));
  });
}

export function subscribeToMySubmission(
  roomPin: string,
  roundIndex: number,
  _uid: string,
  onSub: (sub: RoomSubmission | null) => void,
): () => void {
  return addChannelListener(roomPin, (snap) => {
    if (snap.mySubmission && snap.mySubmission.roundIndex === roundIndex) {
      onSub(snap.mySubmission);
    } else {
      onSub(null);
    }
  });
}
