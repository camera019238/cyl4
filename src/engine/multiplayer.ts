import {
  type AvatarColor,
  getSessionBearerToken,
  getSessionUserUid,
} from '../contexts/AuthContext';
import { generateCifrasRound, solveCifras } from './cifras';
import { dictionaryEngine, normalizeWord } from './dictionary';
import type { GamePhase } from './storage';

export type RoomStatus = 'lobby' | 'playing' | 'round_results' | 'finished';
export type MultiplayerFormatMode = 'alterno' | 'cifras' | 'letras';
export type TeamId = 'A' | 'B';
export type ReactionSoundCue = 'gong' | 'combo' | 'tile';

export interface RoomChatMessage {
  id: string;
  uid: string;
  displayName: string;
  avatarColor: AvatarColor;
  text: string;
  timestampMs: number;
  system?: boolean;
}

export interface RoomReaction {
  id: string;
  uid: string;
  displayName: string;
  emoji: string;
  soundCue?: ReactionSoundCue;
  timestampMs: number;
}

export interface RoomRoundSummary {
  roundIndex: number;
  phase: GamePhase;
  challengeLabel: string;
  bestPossible: string;
  winnerName: string;
  winnerPoints: number;
  doubled: boolean;
}

export interface PublicRoomSummary {
  roomPin: string;
  title: string;
  hostName: string;
  status: RoomStatus;
  formatMode: MultiplayerFormatMode;
  teamMode: boolean;
  doubleFinalRound: boolean;
  playerCount: number;
  roundIndex: number;
  totalRounds: number;
  updatedAt: number;
}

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
  isPublic?: boolean;
  formatMode?: MultiplayerFormatMode;
  teamMode?: boolean;
  speedBonusEnabled?: boolean;
  doubleFinalRound?: boolean;
  extensionsUsed?: number;
  chat?: RoomChatMessage[];
  reactions?: RoomReaction[];
  roundHistory?: RoomRoundSummary[];
}

export interface RoomPlayer {
  uid: string;
  roomPin: string;
  hostUid: string;
  displayName: string;
  photoURL?: string;
  avatarColor: AvatarColor;
  score: number;
  lastRoundPoints: number;
  lastRoundAnswer: string;
  lastRoundDetail: string;
  lastSubmittedRound: number;
  streak: number;
  ready?: boolean;
  team?: TeamId;
  lastSeenAtMs?: number;
  exactCount?: number;
  bestWord?: string;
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

export interface RoomSnapshotPayload {
  serverNowMs?: number;
  room: MultiplayerRoom;
  players: RoomPlayer[];
  mySubmission: RoomSubmission | null;
  hostSubmissions: RoomSubmission[];
  answeredUids?: string[];
}

class MpApiError extends Error {
  status: number;
  isStaticFallbackEligible: boolean;

  constructor(
    message: string,
    status: number,
    isStaticFallbackEligible: boolean,
  ) {
    super(message);
    this.status = status;
    this.isStaticFallbackEligible = isStaticFallbackEligible;
  }
}

export function resolvePhaseForMode(
  formatMode: MultiplayerFormatMode | undefined,
  roundIndex: number,
): GamePhase {
  if (formatMode === 'cifras') return 'cifras';
  if (formatMode === 'letras') return 'letras';
  return roundIndex % 2 === 0 ? 'cifras' : 'letras';
}

function resolveActiveUid(overrideUid?: string): string {
  if (overrideUid) return overrideUid;
  const ctxUid = getSessionUserUid();
  if (ctxUid) return ctxUid;
  const tok = getSessionBearerToken();
  return tok ? `usr_${tok.slice(0, 16)}` : 'anon';
}

// Local storage & BroadcastChannel fallback when running on static hosting or offline
interface LocalMultiplayerData {
  room: MultiplayerRoom;
  players: RoomPlayer[];
  submissions: Record<string, RoomSubmission>;
  updatedAt?: number;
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
  const stamped: LocalMultiplayerData = { ...data, updatedAt: Date.now() };
  try {
    localStorage.setItem(`${LOCAL_MP_PREFIX}${pin}`, JSON.stringify(stamped));
  } catch {
    // Ignore storage limits
  }
  broadcastLocalRoomSync(pin, stamped);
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

function buildLocalSnapshot(
  data: LocalMultiplayerData,
  uid: string,
): RoomSnapshotPayload {
  const isHost = data.room.hostUid === uid;
  const hostSubs = isHost
    ? Object.values(data.submissions).filter(
        (s) => s.roundIndex === data.room.roundIndex,
      )
    : [];
  const answeredUids = Object.values(data.submissions)
    .filter((s) => s.roundIndex === data.room.roundIndex)
    .map((s) => s.uid);
  const mySub = data.submissions[`${data.room.roundIndex}_${uid}`] ?? null;
  const sortedPlayers = [...data.players].sort(
    (a, b) =>
      b.score - a.score ||
      b.streak - a.streak ||
      a.displayName.localeCompare(b.displayName, 'es'),
  );
  return {
    serverNowMs: Date.now(),
    room: data.room,
    players: sortedPlayers,
    mySubmission: mySub,
    hostSubmissions: hostSubs,
    answeredUids,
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
    notifyChannel(channel, buildLocalSnapshot(data, resolveActiveUid()));
  }
}

async function mpFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getSessionBearerToken();
  const uid = getSessionUserUid();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (uid) {
    headers['X-User-Uid'] = uid;
  }

  let res: Response;
  try {
    res = await fetch(url, { ...options, headers });
  } catch {
    throw new MpApiError('Error de conexión con el servidor multijugador.', 0, true);
  }

  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  const isJson = contentType.includes('application/json');
  const data = (isJson ? await res.json().catch(() => ({})) : {}) as T & {
    error?: string;
  };

  if (!res.ok) {
    const staticEligible =
      res.status === 405 ||
      res.status === 501 ||
      (res.status === 404 && !isJson);
    throw new MpApiError(
      data.error || `Error multijugador (${res.status})`,
      res.status,
      staticEligible,
    );
  }
  return data;
}

// Multiplexed SSE connection per room PIN so multiple React subscriptions share 1 stream
interface RoomStreamChannel {
  roomPin: string;
  latest: RoomSnapshotPayload | null;
  listeners: Set<(snap: RoomSnapshotPayload | null) => void>;
  abortCtrl: AbortController;
  pollTimer: number | null;
  closed: boolean;
  pollIntervalMs: number;
}

const activeChannels = new Map<string, RoomStreamChannel>();

function notifyChannel(
  channel: RoomStreamChannel,
  snap: RoomSnapshotPayload | null,
): void {
  channel.latest = snap;
  for (const fn of channel.listeners) {
    fn(snap);
  }
}

function getOrStartChannel(roomPin: string, pollIntervalMs = 3000): RoomStreamChannel {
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
    pollIntervalMs,
  };
  activeChannels.set(roomPin, channel);

  const bc = getBroadcastChannel(roomPin);
  if (bc) {
    bc.onmessage = (e) => {
      if (e.data && e.data.pin === roomPin) {
        if (e.data.closed) {
          notifyChannel(channel, null);
        } else if (e.data.data) {
          notifyChannel(
            channel,
            buildLocalSnapshot(e.data.data, resolveActiveUid()),
          );
        }
      }
    };
  }

  const connectStream = async () => {
    while (!channel.closed) {
      const token = getSessionBearerToken();
      const uid = getSessionUserUid();
      if (!token) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
      try {
        const headers: Record<string, string> = {
          Authorization: `Bearer ${token}`,
        };
        if (uid) headers['X-User-Uid'] = uid;

        const res = await fetch(`/api/multiplayer/rooms/${roomPin}/stream`, {
          headers,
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
                  const parsed = JSON.parse(jsonStr) as RoomSnapshotPayload & {
                    closed?: boolean;
                  };
                  if (parsed.closed) {
                    channel.closed = true;
                    notifyChannel(channel, null);
                    return;
                  }
                  notifyChannel(channel, parsed);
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

  const fetchSnapshot = async () => {
    if (channel.closed) return;
    try {
      const snap = await mpFetch<RoomSnapshotPayload>(
        `/api/multiplayer/rooms/${roomPin}/state`,
      );
      notifyChannel(channel, snap);
    } catch (err) {
      if (
        err instanceof MpApiError &&
        !err.isStaticFallbackEligible &&
        err.status === 404
      ) {
        const local = getLocalRoomData(roomPin);
        if (local) {
          notifyChannel(channel, buildLocalSnapshot(local, resolveActiveUid()));
        } else if (channel.latest !== null) {
          notifyChannel(channel, null);
        }
        return;
      }
      const local = getLocalRoomData(roomPin);
      if (local) {
        notifyChannel(channel, buildLocalSnapshot(local, resolveActiveUid()));
      }
    }
  };

  void fetchSnapshot();
  void connectStream();
  channel.pollTimer = window.setInterval(() => {
    void fetchSnapshot();
  }, channel.pollIntervalMs);

  return channel;
}

function addChannelListener(
  roomPin: string,
  listener: (snap: RoomSnapshotPayload | null) => void,
  pollIntervalMs = 3000,
): () => void {
  const channel = getOrStartChannel(roomPin, pollIntervalMs);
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

export async function listPublicRooms(): Promise<PublicRoomSummary[]> {
  try {
    const res = await mpFetch<{ rooms: PublicRoomSummary[] }>(
      '/api/multiplayer/rooms',
    );
    return Array.isArray(res.rooms) ? res.rooms : [];
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      return [];
    }
    const list: PublicRoomSummary[] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith(LOCAL_MP_PREFIX)) continue;
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as LocalMultiplayerData;
        if (
          parsed?.room &&
          parsed.room.isPublic !== false &&
          parsed.room.status !== 'finished'
        ) {
          list.push({
            roomPin: parsed.room.roomPin,
            title: parsed.room.title,
            hostName: parsed.room.hostName,
            status: parsed.room.status,
            formatMode: parsed.room.formatMode ?? 'alterno',
            teamMode: Boolean(parsed.room.teamMode),
            doubleFinalRound: Boolean(parsed.room.doubleFinalRound),
            playerCount: parsed.players.length,
            roundIndex: parsed.room.roundIndex,
            totalRounds: parsed.room.totalRounds,
            updatedAt: parsed.updatedAt ?? Date.now(),
          });
        }
      }
    } catch {
      // Ignore storage read errors
    }
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  }
}

export async function createMultiplayerRoom(params: {
  hostUid: string;
  hostName: string;
  title: string;
  totalRounds: number;
  cifrasSeconds: number;
  letrasSeconds: number;
  avatarColor: AvatarColor;
  photoURL?: string;
  isPublic?: boolean;
  formatMode?: MultiplayerFormatMode;
  teamMode?: boolean;
  speedBonusEnabled?: boolean;
  doubleFinalRound?: boolean;
}): Promise<string> {
  const formatMode: MultiplayerFormatMode = params.formatMode ?? 'alterno';
  const isPublic = params.isPublic !== false;
  const teamMode = params.teamMode === true;
  const speedBonusEnabled = params.speedBonusEnabled !== false;
  const doubleFinalRound = params.doubleFinalRound === true;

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
          isPublic,
          formatMode,
          teamMode,
          speedBonusEnabled,
          doubleFinalRound,
        }),
      },
    );
    return res.roomPin;
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      throw err;
    }
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    const now = Date.now();
    const room: MultiplayerRoom = {
      roomPin: pin,
      hostUid: params.hostUid,
      hostName: params.hostName,
      title: params.title || `Plató de ${params.hostName}`,
      status: 'lobby',
      totalRounds: params.totalRounds,
      roundIndex: 0,
      roundPhase: resolvePhaseForMode(formatMode, 0),
      cifrasSeconds: params.cifrasSeconds,
      letrasSeconds: params.letrasSeconds,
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
      chat: [
        {
          id: `sys_${now}`,
          uid: 'system',
          displayName: 'Plató TV',
          avatarColor: 'amber',
          text: `${params.hostName} ha abierto el plató (${pin}).`,
          timestampMs: now,
          system: true,
        },
      ],
      reactions: [],
      roundHistory: [],
    };
    const player: RoomPlayer = {
      uid: params.hostUid,
      roomPin: pin,
      hostUid: params.hostUid,
      displayName: params.hostName,
      photoURL: params.photoURL,
      avatarColor: params.avatarColor,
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
  photoURL?: string;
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
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      throw err;
    }
    const localData = getLocalRoomData(pin);
    if (!localData) {
      throw new Error(`No existe ninguna sala activa con el PIN ${pin}.`);
    }
    const exists = localData.players.find((p) => p.uid === params.uid);
    const now = Date.now();
    if (!exists) {
      const countA = localData.players.filter((p) => p.team !== 'B').length;
      const countB = localData.players.filter((p) => p.team === 'B').length;
      localData.players.push({
        uid: params.uid,
        roomPin: pin,
        hostUid: localData.room.hostUid,
        displayName: params.displayName,
        photoURL: params.photoURL,
        avatarColor: params.avatarColor,
        score: 0,
        lastRoundPoints: 0,
        lastRoundAnswer: '',
        lastRoundDetail: '',
        lastSubmittedRound: -1,
        streak: 0,
        ready: false,
        team: countA <= countB ? 'A' : 'B',
        lastSeenAtMs: now,
        exactCount: 0,
        bestWord: '',
      });
      localData.room.chat = [
        ...(localData.room.chat ?? []),
        {
          id: `sys_${now}`,
          uid: 'system',
          displayName: 'Plató TV',
          avatarColor: 'amber' as AvatarColor,
          text: `${params.displayName} se ha unido al plató.`,
          timestampMs: now,
          system: true,
        },
      ].slice(-40);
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
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      return;
    }
    const local = getLocalRoomData(pin);
    if (local) {
      local.players = local.players.filter((p) => p.uid !== uid);
      saveLocalRoomData(pin, local);
    }
  }
}

export async function closeMultiplayerRoom(roomPin: string): Promise<void> {
  const pin = roomPin.replace(/\D/g, '').slice(0, 6);
  if (!pin) return;
  try {
    await mpFetch(`/api/multiplayer/rooms/${pin}`, { method: 'DELETE' });
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      throw err;
    }
  } finally {
    try {
      localStorage.removeItem(`${LOCAL_MP_PREFIX}${pin}`);
    } catch {
      // Ignore storage cleanup errors
    }
    const bc = getBroadcastChannel(pin);
    if (bc) {
      try {
        bc.postMessage({ type: 'sync', pin, closed: true });
      } catch {
        // Ignore broadcast errors
      }
    }
    const channel = activeChannels.get(pin);
    if (channel) {
      channel.closed = true;
      channel.abortCtrl.abort();
      if (channel.pollTimer !== null) {
        window.clearInterval(channel.pollTimer);
      }
      notifyChannel(channel, null);
      activeChannels.delete(pin);
    }
  }
}

export async function kickRoomPlayer(
  roomPin: string,
  targetUid: string,
): Promise<void> {
  try {
    await mpFetch(`/api/multiplayer/rooms/${roomPin}/players/${targetUid}`, {
      method: 'DELETE',
    });
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      throw err;
    }
    const local = getLocalRoomData(roomPin);
    if (local) {
      local.players = local.players.filter((p) => p.uid !== targetUid);
      saveLocalRoomData(roomPin, local);
    }
  }
}

export async function toggleRoomReadyOrTeam(
  roomPin: string,
  uid: string,
  opts: { ready?: boolean; team?: TeamId },
): Promise<void> {
  try {
    await mpFetch(`/api/multiplayer/rooms/${roomPin}/ready`, {
      method: 'POST',
      body: JSON.stringify(opts),
    });
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      throw err;
    }
    const local = getLocalRoomData(roomPin);
    if (local) {
      const target = local.players.find((p) => p.uid === uid);
      if (target) {
        if (typeof opts.ready === 'boolean') target.ready = opts.ready;
        if (opts.team === 'A' || opts.team === 'B') target.team = opts.team;
        target.lastSeenAtMs = Date.now();
        saveLocalRoomData(roomPin, local);
      }
    }
  }
}

export async function sendRoomChatMessage(
  roomPin: string,
  uid: string,
  displayName: string,
  avatarColor: AvatarColor,
  text: string,
): Promise<void> {
  const clean = text.trim().slice(0, 160);
  if (!clean) return;
  try {
    await mpFetch(`/api/multiplayer/rooms/${roomPin}/chat`, {
      method: 'POST',
      body: JSON.stringify({ text: clean }),
    });
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      throw err;
    }
    const local = getLocalRoomData(roomPin);
    if (local) {
      const now = Date.now();
      local.room.chat = [
        ...(local.room.chat ?? []),
        {
          id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
          uid,
          displayName,
          avatarColor,
          text: clean,
          timestampMs: now,
        },
      ].slice(-40);
      saveLocalRoomData(roomPin, local);
    }
  }
}

export async function sendRoomReaction(
  roomPin: string,
  uid: string,
  displayName: string,
  emoji: string,
  soundCue?: ReactionSoundCue,
): Promise<void> {
  try {
    await mpFetch(`/api/multiplayer/rooms/${roomPin}/reaction`, {
      method: 'POST',
      body: JSON.stringify({ emoji, soundCue }),
    });
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      return;
    }
    const local = getLocalRoomData(roomPin);
    if (local) {
      const now = Date.now();
      local.room.reactions = [
        ...(local.room.reactions ?? []).filter((r) => now - r.timestampMs < 20_000),
        {
          id: `rx_${now}_${Math.random().toString(36).slice(2, 6)}`,
          uid,
          displayName,
          emoji,
          soundCue,
          timestampMs: now,
        },
      ].slice(-18);
      saveLocalRoomData(roomPin, local);
    }
  }
}

export async function extendRoomRoundTimer(roomPin: string): Promise<void> {
  try {
    await mpFetch(`/api/multiplayer/rooms/${roomPin}/timer`, {
      method: 'POST',
    });
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      throw err;
    }
    const local = getLocalRoomData(roomPin);
    if (local && local.room.status === 'playing') {
      const used = local.room.extensionsUsed ?? 0;
      if (used >= 2) {
        throw new Error('Límite de prórrogas alcanzado en esta ronda.');
      }
      local.room.extensionsUsed = used + 1;
      local.room.roundEndsAtMs = Math.max(Date.now(), local.room.roundEndsAtMs) + 15_000;
      saveLocalRoomData(roomPin, local);
    }
  }
}

export async function startNextRoomRound(
  room: MultiplayerRoom,
  nextRoundIndex: number,
): Promise<void> {
  const phase = resolvePhaseForMode(room.formatMode, nextRoundIndex);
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
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      throw err;
    }
    const local = getLocalRoomData(room.roomPin);
    if (local) {
      const now = Date.now();
      const dur =
        (phase === 'cifras' ? local.room.cifrasSeconds : local.room.letrasSeconds) *
        1000;
      local.room.status = 'playing';
      local.room.roundIndex = nextRoundIndex;
      local.room.roundPhase = phase;
      local.room.target = target;
      local.room.numbers = numbers;
      local.room.letters = letters;
      local.room.bestPossible = '';
      local.room.extensionsUsed = 0;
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
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      throw err;
    }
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
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      throw err;
    }
    const local = getLocalRoomData(room.roomPin);
    if (local) {
      const durationMs = Math.max(
        1000,
        (local.room.roundPhase === 'cifras'
          ? local.room.cifrasSeconds
          : local.room.letrasSeconds) * 1000,
      );
      const isDoubled =
        Boolean(local.room.doubleFinalRound) &&
        local.room.roundIndex >= local.room.totalRounds - 1;
      const multiplier = isDoubled ? 2 : 1;

      local.room.status = 'round_results';
      local.room.bestPossible = bestPossible;
      let winnerName = 'Nadie';
      let winnerPoints = 0;

      for (const p of local.players) {
        const sub = local.submissions[`${local.room.roundIndex}_${p.uid}`];
        let earned = 0;
        let answer = 'Sin respuesta';
        let detail = 'Tiempo agotado';

        if (sub) {
          answer = sub.answer;
          detail = sub.detail;
          if (sub.points > 0) {
            const timeRatio = Math.max(0, 1 - sub.elapsedMs / durationMs);
            const speedBonus = speedBonusEnabled ? Math.round(timeRatio * 5) : 0;
            earned = (sub.points + speedBonus) * multiplier;
            if (speedBonus > 0) {
              detail = `${detail} · +${speedBonus} rapidez`;
            }
            if (isDoubled) {
              detail = `${detail} · ×2 Final`;
            }
            if (local.room.roundPhase === 'cifras' && sub.points >= 10) {
              p.exactCount = (p.exactCount ?? 0) + 1;
            } else if (local.room.roundPhase === 'letras') {
              const cleanW = normalizeWord(sub.answer).replace(/[^A-ZÑ]/g, '');
              if (cleanW.length > (p.bestWord?.length ?? 0)) {
                p.bestWord = cleanW;
              }
            }
          }
        }

        p.score += earned;
        p.lastRoundPoints = earned;
        p.lastRoundAnswer = answer;
        p.lastRoundDetail = detail;
        p.lastSubmittedRound = local.room.roundIndex;
        p.streak = earned > 0 ? p.streak + 1 : 0;
        if (earned > winnerPoints) {
          winnerPoints = earned;
          winnerName = p.displayName;
        }
      }

      local.room.roundHistory = [
        ...(local.room.roundHistory ?? []),
        {
          roundIndex: local.room.roundIndex,
          phase: local.room.roundPhase,
          challengeLabel:
            local.room.roundPhase === 'cifras'
              ? `Objetivo ${local.room.target}`
              : local.room.letters.join(' '),
          bestPossible,
          winnerName,
          winnerPoints,
          doubled: isDoubled,
        },
      ];
      saveLocalRoomData(room.roomPin, local);
    }
  }
}

export async function finishMultiplayerMatch(roomPin: string): Promise<void> {
  try {
    await mpFetch(`/api/multiplayer/rooms/${roomPin}/finish`, {
      method: 'POST',
    });
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      throw err;
    }
    const local = getLocalRoomData(roomPin);
    if (local) {
      local.room.status = 'finished';
      saveLocalRoomData(roomPin, local);
    }
  }
}

export async function rematchMultiplayerRoom(roomPin: string): Promise<void> {
  try {
    await mpFetch(`/api/multiplayer/rooms/${roomPin}/rematch`, {
      method: 'POST',
    });
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      throw err;
    }
    const local = getLocalRoomData(roomPin);
    if (local) {
      const now = Date.now();
      local.room.status = 'lobby';
      local.room.roundIndex = 0;
      local.room.roundPhase = resolvePhaseForMode(local.room.formatMode, 0);
      local.room.roundStartedAtMs = 0;
      local.room.roundEndsAtMs = 0;
      local.room.target = 0;
      local.room.numbers = [];
      local.room.letters = [];
      local.room.bestPossible = '';
      local.room.extensionsUsed = 0;
      local.room.roundHistory = [];
      local.submissions = {};
      for (const p of local.players) {
        p.score = 0;
        p.lastRoundPoints = 0;
        p.lastRoundAnswer = '';
        p.lastRoundDetail = '';
        p.lastSubmittedRound = -1;
        p.streak = 0;
        p.exactCount = 0;
        p.bestWord = '';
        p.ready = p.uid === local.room.hostUid;
      }
      local.room.chat = [
        ...(local.room.chat ?? []),
        {
          id: `sys_${now}`,
          uid: 'system',
          displayName: 'Plató TV',
          avatarColor: 'amber' as AvatarColor,
          text: '🔄 ¡El anfitrión ha abierto una revancha en la misma sala!',
          timestampMs: now,
          system: true,
        },
      ].slice(-40);
      saveLocalRoomData(roomPin, local);
    }
  }
}

export async function updateMultiplayerRoomConfig(
  roomPin: string,
  patch: {
    formatMode?: MultiplayerFormatMode;
    totalRounds?: number;
    cifrasSeconds?: number;
    letrasSeconds?: number;
    teamMode?: boolean;
    doubleFinalRound?: boolean;
    speedBonusEnabled?: boolean;
  },
): Promise<void> {
  try {
    await mpFetch(`/api/multiplayer/rooms/${roomPin}/config`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  } catch (err) {
    if (err instanceof MpApiError && !err.isStaticFallbackEligible) {
      throw err;
    }
    const local = getLocalRoomData(roomPin);
    if (local && local.room.status === 'lobby') {
      if (patch.formatMode) {
        local.room.formatMode = patch.formatMode;
        local.room.roundPhase = resolvePhaseForMode(patch.formatMode, 0);
      }
      if (patch.totalRounds !== undefined) {
        local.room.totalRounds = Math.max(2, Math.min(16, Math.round(patch.totalRounds)));
      }
      if (patch.cifrasSeconds !== undefined) {
        local.room.cifrasSeconds = Math.max(15, Math.min(90, Math.round(patch.cifrasSeconds)));
      }
      if (patch.letrasSeconds !== undefined) {
        local.room.letrasSeconds = Math.max(15, Math.min(90, Math.round(patch.letrasSeconds)));
      }
      if (patch.teamMode !== undefined) {
        local.room.teamMode = patch.teamMode;
      }
      if (patch.doubleFinalRound !== undefined) {
        local.room.doubleFinalRound = patch.doubleFinalRound;
      }
      if (patch.speedBonusEnabled !== undefined) {
        local.room.speedBonusEnabled = patch.speedBonusEnabled;
      }
      saveLocalRoomData(roomPin, local);
    }
  }
}

export function subscribeToRoomSnapshot(
  roomPin: string,
  onSnapshot: (snap: RoomSnapshotPayload | null) => void,
  pollIntervalMs = 3000,
): () => void {
  return addChannelListener(roomPin, onSnapshot, pollIntervalMs);
}

export function subscribeToRoom(
  roomPin: string,
  onRoom: (room: MultiplayerRoom | null) => void,
): () => void {
  return addChannelListener(roomPin, (snap) => {
    onRoom(snap ? snap.room : null);
  });
}

export function subscribeToRoomPlayers(
  roomPin: string,
  onPlayers: (players: RoomPlayer[]) => void,
): () => void {
  return addChannelListener(roomPin, (snap) => {
    onPlayers(snap ? snap.players : []);
  });
}

export function subscribeToRoomSubmissionsForHost(
  roomPin: string,
  hostUid: string,
  roundIndex: number,
  onSubs: (subs: RoomSubmission[]) => void,
): () => void {
  return addChannelListener(roomPin, (snap) => {
    if (!snap || snap.room.hostUid !== hostUid) {
      onSubs([]);
      return;
    }
    onSubs(snap.hostSubmissions.filter((s) => s.roundIndex === roundIndex));
  });
}

export function subscribeToMySubmission(
  roomPin: string,
  roundIndex: number,
  uid: string,
  onSub: (sub: RoomSubmission | null) => void,
): () => void {
  return addChannelListener(roomPin, (snap) => {
    if (
      snap &&
      snap.mySubmission &&
      snap.mySubmission.roundIndex === roundIndex &&
      (!snap.mySubmission.uid || snap.mySubmission.uid === uid)
    ) {
      onSub(snap.mySubmission);
    } else {
      onSub(null);
    }
  });
}
