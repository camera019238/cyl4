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
    if (channel.closed || !getSessionBearerToken()) return;
    try {
      const snap = await mpFetch<RoomSnapshotPayload>(
        `/api/multiplayer/rooms/${roomPin}/state`,
      );
      notifyChannel(channel, snap);
    } catch {
      // Ignore transient poll errors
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
}

export async function leaveMultiplayerRoom(
  roomPin: string,
  _uid: string,
): Promise<void> {
  const pin = roomPin.replace(/\D/g, '').slice(0, 6);
  if (!pin) return;
  await mpFetch(`/api/multiplayer/rooms/${pin}/leave`, { method: 'DELETE' });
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

  await mpFetch(`/api/multiplayer/rooms/${room.roomPin}/start-round`, {
    method: 'POST',
    body: JSON.stringify({
      roundIndex: nextRoundIndex,
      target,
      numbers,
      letters,
    }),
  });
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

  await mpFetch(`/api/multiplayer/rooms/${room.roomPin}/finalize`, {
    method: 'POST',
    body: JSON.stringify({
      bestPossible,
      speedBonusEnabled,
    }),
  });
}

export async function finishMultiplayerMatch(roomPin: string): Promise<void> {
  await mpFetch(`/api/multiplayer/rooms/${roomPin}/finish`, {
    method: 'POST',
  });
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
