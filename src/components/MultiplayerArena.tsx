import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import QRCode from 'qrcode';
import {
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Flame,
  Globe,
  Hash,
  History,
  Link2,
  LogOut,
  MessageSquare,
  Music,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Send,
  Shield,
  Shuffle,
  Sparkles,
  Trophy,
  Undo2,
  UserCheck,
  UserMinus,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { type AvatarColor, useAuth } from '../contexts/AuthContext';
import {
  type CifrasOperator,
  evaluateCifrasOperation,
  formatOpSymbol,
  scoreCifrasDifference,
} from '../engine/cifras';
import { dictionaryEngine, normalizeWord } from '../engine/dictionary';
import { verifyWordViaApi } from '../engine/letrasApi';
import {
  closeMultiplayerRoom,
  createMultiplayerRoom,
  extendRoomRoundTimer,
  finalizeRoomRound,
  finishMultiplayerMatch,
  joinMultiplayerRoom,
  kickRoomPlayer,
  leaveMultiplayerRoom,
  listPublicRooms,
  type MultiplayerFormatMode,
  type MultiplayerRoom,
  type PublicRoomSummary,
  type ReactionSoundCue,
  rematchMultiplayerRoom,
  resolvePhaseForMode,
  type RoomPlayer,
  type RoomSubmission,
  sendRoomChatMessage,
  sendRoomReaction,
  startNextRoomRound,
  submitPlayerAnswer,
  subscribeToRoomSnapshot,
  type TeamId,
  toggleRoomReadyOrTeam,
  updateMultiplayerRoomConfig,
} from '../engine/multiplayer';
import { soundEngine } from '../engine/sound';
import type { AppSettings, PlayerStats } from '../engine/storage';
import { AuthPanel } from './AuthModal';
import {
  CountdownClimaxOverlay,
  getCountdownClimaxStageClass,
} from './CountdownClimaxOverlay';

interface MultiplayerArenaProps {
  stats: PlayerStats;
  settings?: AppSettings;
  initialPin?: string;
  onSyncMatchWin?: (won: boolean) => void;
  onHostedRoomLockChange?: (lockedPin: string | null) => void;
}

interface MultiCifrasTile {
  id: string;
  val: number;
  isOriginal: boolean;
  used: boolean;
}

interface MultiCifrasStep {
  id: string;
  a: number;
  op: CifrasOperator;
  b: number;
  result: number;
  tileAId: string;
  tileBId: string;
  resultTileId: string;
  text: string;
}

interface MultiLetrasTile {
  id: string;
  letter: string;
  used: boolean;
}

const COLOR_BADGES: Record<
  AvatarColor,
  { bg: string; border: string; text: string; solid: string }
> = {
  cyan: {
    bg: 'bg-cyan-500/15',
    border: 'border-cyan-400/50',
    text: 'text-cyan-200',
    solid: 'bg-cyan-500',
  },
  amber: {
    bg: 'bg-amber-500/15',
    border: 'border-amber-400/50',
    text: 'text-amber-200',
    solid: 'bg-amber-400',
  },
  emerald: {
    bg: 'bg-emerald-500/15',
    border: 'border-emerald-400/50',
    text: 'text-emerald-200',
    solid: 'bg-emerald-400',
  },
  rose: {
    bg: 'bg-rose-500/15',
    border: 'border-rose-400/50',
    text: 'text-rose-200',
    solid: 'bg-rose-400',
  },
  violet: {
    bg: 'bg-violet-500/15',
    border: 'border-violet-400/50',
    text: 'text-violet-200',
    solid: 'bg-violet-400',
  },
};

const AVATAR_COLOR_LIST: AvatarColor[] = [
  'cyan',
  'amber',
  'emerald',
  'rose',
  'violet',
];

const QUICK_REACTIONS: {
  emoji: string;
  label: string;
  soundCue?: ReactionSoundCue;
}[] = [
  { emoji: '👏', label: 'Aplauso', soundCue: 'tile' },
  { emoji: '🔥', label: 'En racha', soundCue: 'combo' },
  { emoji: '💡', label: 'Idea' },
  { emoji: '🔔', label: 'Gong', soundCue: 'gong' },
  { emoji: '🎉', label: 'Celebrar', soundCue: 'combo' },
  { emoji: '⚡', label: 'Rápido' },
];

const FORMAT_LABELS: Record<MultiplayerFormatMode, string> = {
  alterno: 'Alterno (C&L)',
  cifras: 'Sólo Cifras',
  letras: 'Sólo Letras',
};

interface MpModePreset {
  id: string;
  label: string;
  subtitle: string;
  formatMode: MultiplayerFormatMode;
  totalRounds: number;
  cifrasSeconds: number;
  letrasSeconds: number;
  teamMode: boolean;
  doubleFinalRound: boolean;
  speedBonusEnabled: boolean;
}

const MP_MODE_PRESETS: MpModePreset[] = [
  {
    id: 'clasico_tv',
    label: 'Clásico TV',
    subtitle: '6 rondas · C&L · Final ×2',
    formatMode: 'alterno',
    totalRounds: 6,
    cifrasSeconds: 40,
    letrasSeconds: 30,
    teamMode: false,
    doubleFinalRound: true,
    speedBonusEnabled: true,
  },
  {
    id: 'relampago',
    label: 'Relámpago',
    subtitle: '4 rondas · 25s/20s · Turbo',
    formatMode: 'alterno',
    totalRounds: 4,
    cifrasSeconds: 25,
    letrasSeconds: 20,
    teamMode: false,
    doubleFinalRound: false,
    speedBonusEnabled: true,
  },
  {
    id: 'copa_equipos',
    label: 'Copa Equipos',
    subtitle: '8 rondas · Azul vs Rojo',
    formatMode: 'alterno',
    totalRounds: 8,
    cifrasSeconds: 40,
    letrasSeconds: 30,
    teamMode: true,
    doubleFinalRound: true,
    speedBonusEnabled: true,
  },
  {
    id: 'maraton_cifras',
    label: 'Sólo Cifras',
    subtitle: '6 rondas · 45s cálculo',
    formatMode: 'cifras',
    totalRounds: 6,
    cifrasSeconds: 45,
    letrasSeconds: 30,
    teamMode: false,
    doubleFinalRound: true,
    speedBonusEnabled: true,
  },
  {
    id: 'duelo_lexico',
    label: 'Sólo Letras',
    subtitle: '6 rondas · 30s diccionario',
    formatMode: 'letras',
    totalRounds: 6,
    cifrasSeconds: 40,
    letrasSeconds: 30,
    teamMode: false,
    doubleFinalRound: true,
    speedBonusEnabled: true,
  },
];

export function MultiplayerArena({
  stats: _stats,
  settings,
  initialPin = '',
  onSyncMatchWin,
  onHostedRoomLockChange,
}: MultiplayerArenaProps) {
  const prefersReducedMotion = useReducedMotion();
  const isLowCpu = (settings?.cpuEfficiencyProfile ?? 'balanced') !== 'balanced';
  const throttleUi = Boolean(settings?.throttleTimersAndUi || isLowCpu);
  const limitReactions = Boolean(settings?.limitFloatingReactions || isLowCpu);
  const ambientTensionEnabled =
    (settings?.ambientMusicEnabled ?? true) && !isLowCpu;

  const { user, profile, isVerified, updateAvatarColor } = useAuth();

  // Lobby create/join state
  const [joinPin, setJoinPin] = useState(() =>
    initialPin.replace(/\D/g, '').slice(0, 6),
  );
  const [nickname, setNickname] = useState('');
  const [avatarColor, setAvatarColor] = useState<AvatarColor>('cyan');
  const [roomTitle, setRoomTitle] = useState('');
  const [totalRounds, setTotalRounds] = useState(
    () => settings?.multiplayerDefaultRounds ?? 6,
  );
  const [cifrasSec, setCifrasSec] = useState(
    () => settings?.cifrasTimeLimit || 40,
  );
  const [letrasSec, setLetrasSec] = useState(
    () => settings?.letrasTimeLimit || 30,
  );
  const [formatMode, setFormatMode] =
    useState<MultiplayerFormatMode>('alterno');
  const [isPublicRoom, setIsPublicRoom] = useState(true);
  const [teamMode, setTeamMode] = useState(false);
  const [doubleFinalRound, setDoubleFinalRound] = useState(true);
  const [speedBonusEnabled, setSpeedBonusEnabled] = useState(
    () => settings?.multiplayerSpeedBonusEnabled ?? true,
  );

  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [hubError, setHubError] = useState<string | null>(null);
  const [roomActionError, setRoomActionError] = useState<string | null>(null);
  const [copiedPin, setCopiedPin] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // QR Invite & Audio Controls
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [audioMuted, setAudioMuted] = useState(() => soundEngine.isMuted());
  const [cabeceraPlaying, setCabeceraPlaying] = useState(false);

  // Active room state
  const [activePin, setActivePin] = useState<string | null>(null);
  const [createdByMePin, setCreatedByMePin] = useState<string | null>(null);
  const [room, setRoom] = useState<MultiplayerRoom | null>(null);
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  const [hostSubs, setHostSubs] = useState<RoomSubmission[]>([]);
  const [answeredUids, setAnsweredUids] = useState<string[]>([]);
  const [mySubmission, setMySubmission] = useState<RoomSubmission | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);

  // Chat & History UI
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  // Cifras board state for active round
  const [cifrasTiles, setCifrasTiles] = useState<MultiCifrasTile[]>([]);
  const [cifrasSteps, setCifrasSteps] = useState<MultiCifrasStep[]>([]);
  const [selectedTileA, setSelectedTileA] = useState<string | null>(null);
  const [selectedOp, setSelectedOp] = useState<CifrasOperator | null>(null);
  const [cifrasWarning, setCifrasWarning] = useState<string | null>(null);

  // Letras board state for active round
  const [letrasTiles, setLetrasTiles] = useState<MultiLetrasTile[]>([]);
  const [selectedLetterIds, setSelectedLetterIds] = useState<string[]>([]);
  const [letrasWarning, setLetrasWarning] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const finalizedRoundRef = useRef<number>(-1);
  const initializedRoundKeyRef = useRef<string>('');
  const syncedFinishRef = useRef<string | null>(null);
  const prevStatusRef = useRef<string | null>(null);
  const lastSeenReactionIdRef = useRef<string | null>(null);
  const prevUrgentSecRef = useRef<number>(-1);
  const prevExtensionsRef = useRef<number>(0);

  const isHost = Boolean(room && user && room.hostUid === user.uid);
  const isHostedRoom = Boolean(
    activePin &&
      (createdByMePin === activePin || (room && user && room.hostUid === user.uid)),
  );
  const myPlayer = useMemo(
    () => (user ? players.find((p) => p.uid === user.uid) ?? null : null),
    [players, user],
  );

  useEffect(() => {
    onHostedRoomLockChange?.(isHostedRoom && activePin ? activePin : null);
  }, [isHostedRoom, activePin, onHostedRoomLockChange]);

  useEffect(() => {
    return () => {
      onHostedRoomLockChange?.(null);
    };
  }, [onHostedRoomLockChange]);

  // Sync default nickname & color from profile
  useEffect(() => {
    if (profile?.displayName && !nickname) {
      setNickname(profile.displayName.slice(0, 32));
    } else if (user?.displayName && !nickname) {
      setNickname(user.displayName.slice(0, 32));
    } else if (user?.email && !nickname) {
      setNickname(user.email.split('@')[0].slice(0, 32));
    }
    if (profile?.avatarColor) {
      setAvatarColor(profile.avatarColor);
    }
  }, [profile, user, nickname]);

  // Refresh public rooms directory while on Hub
  const refreshPublicRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const list = await listPublicRooms();
      setPublicRooms(list);
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    if (!isVerified || activePin) return;
    void refreshPublicRooms();
    const interval = window.setInterval(
      () => void refreshPublicRooms(),
      isLowCpu ? 12_000 : 7_000,
    );
    return () => window.clearInterval(interval);
  }, [isVerified, activePin, isLowCpu, refreshPublicRooms]);

  // Generate QR code data URL when requested
  useEffect(() => {
    if (!showQrModal || !room) {
      setQrDataUrl('');
      return;
    }
    const shareUrl = `${window.location.origin}${window.location.pathname}?sala=${room.roomPin}`;
    let cancelled = false;
    void QRCode.toDataURL(shareUrl, {
      width: 196,
      margin: 1,
      color: { dark: '#070D19', light: '#F8FAFC' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [showQrModal, room]);

  // Subscribe to unified room snapshot
  useEffect(() => {
    if (!activePin || !isVerified) return;
    const pollMs = isLowCpu ? 6000 : 3000;
    const unsub = subscribeToRoomSnapshot(
      activePin,
      (snap) => {
        if (!snap) {
          setRoom(null);
          setPlayers([]);
          setHostSubs([]);
          setAnsweredUids([]);
          setMySubmission(null);
          setActivePin(null);
          setCreatedByMePin(null);
          soundEngine.stopAllAudio();
          setCabeceraPlaying(false);
          setHubError('La sala se ha cerrado o no está disponible.');
          return;
        }
        if (typeof snap.serverNowMs === 'number' && snap.serverNowMs > 0) {
          setClockOffsetMs(snap.serverNowMs - Date.now());
        }
        setRoom(snap.room);
        setPlayers(snap.players);
        setHostSubs(snap.hostSubmissions ?? []);
        setAnsweredUids(snap.answeredUids ?? []);
        setMySubmission(
          snap.mySubmission &&
            snap.mySubmission.roundIndex === snap.room.roundIndex
            ? snap.mySubmission
            : null,
        );
      },
      pollMs,
    );
    return () => {
      unsub();
    };
  }, [activePin, isVerified, isLowCpu]);

  // Stop audio if leaving MultiplayerArena
  useEffect(() => {
    return () => {
      soundEngine.stopAllAudio();
    };
  }, []);

  // Trigger audio cues on incoming remote reactions
  useEffect(() => {
    const reactions = room?.reactions ?? [];
    if (reactions.length === 0) return;
    const latest = reactions[reactions.length - 1];
    if (!latest || latest.id === lastSeenReactionIdRef.current) return;
    const prevSeen = lastSeenReactionIdRef.current;
    lastSeenReactionIdRef.current = latest.id;
    if (prevSeen !== null && latest.uid !== user?.uid && latest.soundCue) {
      soundEngine.play(latest.soundCue);
    }
  }, [room?.reactions, user?.uid]);

  // Reset local interactive board ONCE per round when entering playing phase
  useEffect(() => {
    if (!room || room.status !== 'playing') {
      initializedRoundKeyRef.current = '';
      return;
    }
    const roundKey = `${room.roomPin}_${room.roundIndex}_${room.roundPhase}`;
    if (initializedRoundKeyRef.current === roundKey) return;

    initializedRoundKeyRef.current = roundKey;
    finalizedRoundRef.current = -1;
    prevUrgentSecRef.current = -1;
    prevExtensionsRef.current = room.extensionsUsed ?? 0;

    setCifrasWarning(null);
    setLetrasWarning(null);
    setRoomActionError(null);
    setSelectedTileA(null);
    setSelectedOp(null);
    setCifrasSteps([]);
    if (room.roundPhase === 'cifras') {
      setCifrasTiles(
        room.numbers.map((n, i) => ({
          id: `c_${room.roundIndex}_${i}`,
          val: n,
          isOriginal: true,
          used: false,
        })),
      );
      setLetrasTiles([]);
      setSelectedLetterIds([]);
    } else {
      setLetrasTiles(
        room.letters.map((l, i) => ({
          id: `l_${room.roundIndex}_${i}`,
          letter: l,
          used: false,
        })),
      );
      setSelectedLetterIds([]);
      setCifrasTiles([]);
    }
  }, [
    room?.roomPin,
    room?.roundIndex,
    room?.status,
    room?.roundPhase,
    room?.numbers,
    room?.letters,
  ]);

  // Sound cues on status changes + podium cloud stat sync + Cabecera TV music
  useEffect(() => {
    if (!room) {
      prevStatusRef.current = null;
      return;
    }
    if (prevStatusRef.current !== room.status) {
      if (room.status === 'playing') {
        soundEngine.stopCabecera();
        setCabeceraPlaying(false);
        soundEngine.play('gong');
      } else if (room.status === 'round_results') {
        const syncedNow = Date.now() + clockOffsetMs;
        const remAtFinish = Math.max(
          0,
          Math.ceil((room.roundEndsAtMs - syncedNow) / 1000),
        );
        if (remAtFinish <= 1 && soundEngine.isCountdownTrackPlaying()) {
          soundEngine.finishRoundTrackNaturally();
        } else {
          soundEngine.stopRoundTrack();
          soundEngine.play('gong');
        }
      } else if (room.status === 'finished') {
        soundEngine.stopRoundTrack();
        const winner = players[0];
        const won = Boolean(user && winner && winner.uid === user.uid);
        soundEngine.play(won ? 'victory' : 'defeat');
        if (soundEngine.playCabecera(false)) {
          setCabeceraPlaying(true);
        }
        if (
          user &&
          syncedFinishRef.current !== room.roomPin &&
          players.length > 0
        ) {
          syncedFinishRef.current = room.roomPin;
          onSyncMatchWin?.(won);
        }
      } else if (room.status === 'lobby') {
        soundEngine.stopRoundTrack();
        soundEngine.stopCabecera();
        setCabeceraPlaying(false);
      }
      prevStatusRef.current = room.status;
    }
  }, [room, players, user, onSyncMatchWin, clockOffsetMs]);

  // Synchronized countdown clock using server clock offset + CPU-aware tick interval
  useEffect(() => {
    if (!room || room.status !== 'playing') {
      setTimeLeft(0);
      return;
    }
    const updateClock = () => {
      const syncedNow = Date.now() + clockOffsetMs;
      const rem = Math.max(
        0,
        Math.ceil((room.roundEndsAtMs - syncedNow) / 1000),
      );
      setTimeLeft(rem);
    };
    updateClock();
    const intervalMs = throttleUi ? 900 : 250;
    const id = window.setInterval(updateClock, intervalMs);
    return () => window.clearInterval(id);
  }, [room?.status, room?.roundEndsAtMs, clockOffsetMs, throttleUi]);

  // Synchronize all round audio tracks (Csound / Lsound / infinite-loop)
  useEffect(() => {
    if (!room || room.status !== 'playing') {
      return;
    }
    const syncedNow = Date.now() + clockOffsetMs;
    const liveRem = Math.max(
      0,
      Math.ceil((room.roundEndsAtMs - syncedNow) / 1000),
    );
    const configuredDuration =
      room.roundPhase === 'cifras' ? room.cifrasSeconds : room.letrasSeconds;

    if (audioMuted) {
      soundEngine.stopRoundTrack();
      return;
    }

    const currentExt = room.extensionsUsed ?? 0;
    if (currentExt > prevExtensionsRef.current) {
      prevExtensionsRef.current = currentExt;
      soundEngine.syncExtraTime(room.roundPhase, liveRem, configuredDuration);
    }

    const isActiveForAudio = room.status === 'playing' && liveRem > 0;
    soundEngine.syncRoundAudio({
      phase: room.roundPhase,
      timeLeft: liveRem,
      configuredDuration,
      isRoundActive: isActiveForAudio,
      isPaused: false,
      playTensionBeforeCountdown: ambientTensionEnabled || liveRem <= 40,
    });
    if (
      isActiveForAudio &&
      !mySubmission &&
      liveRem > 0 &&
      liveRem <= 10 &&
      liveRem !== prevUrgentSecRef.current &&
      !soundEngine.isRoundTrackPlaying()
    ) {
      prevUrgentSecRef.current = liveRem;
      soundEngine.play('urgent');
    }
  }, [
    room?.status,
    room?.roundPhase,
    room?.cifrasSeconds,
    room?.letrasSeconds,
    room?.roundEndsAtMs,
    room?.extensionsUsed,
    clockOffsetMs,
    timeLeft,
    mySubmission,
    ambientTensionEnabled,
    audioMuted,
  ]);

  // Host auto-finalizes round when everyone answered or server timer expires
  useEffect(() => {
    if (!room || !isHost || room.status !== 'playing') return;
    if (finalizedRoundRef.current === room.roundIndex) return;

    const allAnswered =
      players.length > 0 &&
      players.every(
        (p) =>
          answeredUids.includes(p.uid) ||
          hostSubs.some((s) => s.uid === p.uid),
      );

    const roomSpeedBonus = room.speedBonusEnabled ?? true;

    if (allAnswered) {
      finalizedRoundRef.current = room.roundIndex;
      void finalizeRoomRound(room, players, hostSubs, roomSpeedBonus).catch(
        (err) => {
          finalizedRoundRef.current = -1;
          setRoomActionError(
            err instanceof Error
              ? err.message
              : 'No se pudo cerrar la ronda.',
          );
        },
      );
      return;
    }

    if (!room.roundEndsAtMs || room.roundEndsAtMs <= 0) return;
    const syncedNow = Date.now() + clockOffsetMs;
    const msLeft = room.roundEndsAtMs - syncedNow + 500;
    const timeoutId = window.setTimeout(() => {
      if (finalizedRoundRef.current !== room.roundIndex) {
        finalizedRoundRef.current = room.roundIndex;
        void finalizeRoomRound(room, players, hostSubs, roomSpeedBonus).catch(
          (err) => {
            finalizedRoundRef.current = -1;
            setRoomActionError(
              err instanceof Error
                ? err.message
                : 'No se pudo cerrar la ronda.',
            );
          },
        );
      }
    }, Math.max(900, msLeft));

    return () => window.clearTimeout(timeoutId);
  }, [
    room,
    isHost,
    players,
    hostSubs,
    answeredUids,
    clockOffsetMs,
  ]);

  const currentWord = useMemo(() => {
    const map = new Map(letrasTiles.map((t) => [t.id, t.letter]));
    return selectedLetterIds.map((id) => map.get(id) ?? '').join('');
  }, [letrasTiles, selectedLetterIds]);

  const bestReachedCifras = useMemo(() => {
    if (!room || room.roundPhase !== 'cifras' || cifrasTiles.length === 0) {
      return null;
    }
    const candidates = cifrasTiles.filter((t) => !t.used || !t.isOriginal);
    const pool = candidates.length > 0 ? candidates : cifrasTiles;
    let best = pool[0];
    let bestDiff = Math.abs(best.val - room.target);
    for (const t of pool) {
      const d = Math.abs(t.val - room.target);
      if (d < bestDiff) {
        best = t;
        bestDiff = d;
      }
    }
    return { val: best.val, diff: bestDiff };
  }, [room, cifrasTiles]);

  const teamTotals = useMemo(() => {
    const teamA = players.filter((p) => p.team !== 'B');
    const teamB = players.filter((p) => p.team === 'B');
    const scoreA = teamA.reduce((acc, p) => acc + p.score, 0);
    const scoreB = teamB.reduce((acc, p) => acc + p.score, 0);
    return { teamA, teamB, scoreA, scoreB };
  }, [players]);

  const handleToggleMute = () => {
    const next = !audioMuted;
    soundEngine.setMuted(next);
    setAudioMuted(next);
    if (next) {
      setCabeceraPlaying(false);
    } else {
      soundEngine.play('tick');
    }
  };

  const handleToggleCabecera = () => {
    if (audioMuted) {
      soundEngine.setMuted(false);
      setAudioMuted(false);
    }
    if (cabeceraPlaying) {
      soundEngine.stopCabecera();
      setCabeceraPlaying(false);
    } else {
      if (soundEngine.playCabecera(false)) {
        setCabeceraPlaying(true);
      }
    }
  };

  const applyModePreset = (preset: MpModePreset) => {
    soundEngine.play('tile');
    setFormatMode(preset.formatMode);
    setTotalRounds(preset.totalRounds);
    setCifrasSec(preset.cifrasSeconds);
    setLetrasSec(preset.letrasSeconds);
    setTeamMode(preset.teamMode);
    setDoubleFinalRound(preset.doubleFinalRound);
    setSpeedBonusEnabled(preset.speedBonusEnabled);
  };

  const handleCreateRoom = async (presetOverride?: MpModePreset) => {
    if (!user || !isVerified) return;
    soundEngine.play('tick');
    setBusyAction(true);
    setHubError(null);
    const activePreset = presetOverride;
    if (activePreset) {
      setFormatMode(activePreset.formatMode);
      setTotalRounds(activePreset.totalRounds);
      setCifrasSec(activePreset.cifrasSeconds);
      setLetrasSec(activePreset.letrasSeconds);
      setTeamMode(activePreset.teamMode);
      setDoubleFinalRound(activePreset.doubleFinalRound);
      setSpeedBonusEnabled(activePreset.speedBonusEnabled);
    }
    try {
      const cleanName =
        nickname.trim() ||
        profile?.displayName ||
        user.displayName ||
        'Anfitrión';
      if (profile && avatarColor !== profile.avatarColor) {
        void updateAvatarColor(avatarColor);
      }
      const pin = await createMultiplayerRoom({
        hostUid: user.uid,
        hostName: cleanName,
        title: roomTitle.trim() || `Plató de ${cleanName}`,
        totalRounds: activePreset ? activePreset.totalRounds : totalRounds,
        cifrasSeconds: activePreset ? activePreset.cifrasSeconds : cifrasSec,
        letrasSeconds: activePreset ? activePreset.letrasSeconds : letrasSec,
        avatarColor,
        photoURL: user.photoURL ?? undefined,
        isPublic: isPublicRoom,
        formatMode: activePreset ? activePreset.formatMode : formatMode,
        teamMode: activePreset ? activePreset.teamMode : teamMode,
        speedBonusEnabled: activePreset
          ? activePreset.speedBonusEnabled
          : speedBonusEnabled,
        doubleFinalRound: activePreset
          ? activePreset.doubleFinalRound
          : doubleFinalRound,
      });
      soundEngine.play('exact');
      setCreatedByMePin(pin);
      setActivePin(pin);
    } catch (err) {
      soundEngine.play('error');
      setHubError(
        err instanceof Error ? err.message : 'No se pudo crear la sala.',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleJoinRoomByPin = async (pinOverride?: string) => {
    if (!user || !isVerified) return;
    const targetPin = (pinOverride ?? joinPin).replace(/\D/g, '').slice(0, 6);
    if (targetPin.length !== 6) {
      setHubError('Introduce un PIN válido de 6 dígitos.');
      return;
    }
    soundEngine.play('tick');
    setBusyAction(true);
    setHubError(null);
    try {
      const cleanName =
        nickname.trim() ||
        profile?.displayName ||
        user.displayName ||
        'Concursante';
      if (profile && avatarColor !== profile.avatarColor) {
        void updateAvatarColor(avatarColor);
      }
      const joinedRoom = await joinMultiplayerRoom({
        roomPin: targetPin,
        uid: user.uid,
        displayName: cleanName,
        avatarColor,
        photoURL: user.photoURL ?? undefined,
      });
      soundEngine.play('exact');
      setCreatedByMePin(joinedRoom.hostUid === user.uid ? joinedRoom.roomPin : null);
      setActivePin(joinedRoom.roomPin);
    } catch (err) {
      soundEngine.play('error');
      setHubError(
        err instanceof Error ? err.message : 'No se pudo entrar a la sala.',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleCloseRoom = async () => {
    const pinToClose = activePin ?? createdByMePin;
    if (!pinToClose || !user) return;
    setBusyAction(true);
    setRoomActionError(null);
    try {
      await closeMultiplayerRoom(pinToClose);
      soundEngine.stopAllAudio();
      setCabeceraPlaying(false);
      soundEngine.play('undo');
      setCreatedByMePin(null);
      setActivePin(null);
      setRoom(null);
      setPlayers([]);
      setHostSubs([]);
      setAnsweredUids([]);
      setMySubmission(null);
      setShowQrModal(false);
      void refreshPublicRooms();
    } catch (err) {
      soundEngine.play('error');
      setRoomActionError(
        err instanceof Error
          ? err.message
          : 'No se pudo cerrar la sala. Inténtalo de nuevo.',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (!activePin || !user) return;
    if (isHost || isHostedRoom || createdByMePin === activePin) {
      await handleCloseRoom();
      return;
    }
    soundEngine.stopAllAudio();
    setCabeceraPlaying(false);
    soundEngine.play('tick');
    const pinToLeave = activePin;
    setActivePin(null);
    setCreatedByMePin(null);
    setRoom(null);
    setPlayers([]);
    setHostSubs([]);
    setAnsweredUids([]);
    setMySubmission(null);
    setShowQrModal(false);
    try {
      await leaveMultiplayerRoom(pinToLeave, user.uid);
    } catch {
      // Ignore cleanup errors
    }
    void refreshPublicRooms();
  };

  const handleCopyPin = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.roomPin);
      soundEngine.play('tick');
      setCopiedPin(true);
      setTimeout(() => setCopiedPin(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCopyInviteLink = async () => {
    if (!room) return;
    const url = `${window.location.origin}${window.location.pathname}?sala=${room.roomPin}`;
    try {
      await navigator.clipboard.writeText(url);
      soundEngine.play('tick');
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      // Clipboard blocked
    }
  };

  const handleToggleReady = async () => {
    if (!room || !user || !myPlayer) return;
    soundEngine.play('tick');
    try {
      await toggleRoomReadyOrTeam(room.roomPin, user.uid, {
        ready: !myPlayer.ready,
      });
    } catch (err) {
      setRoomActionError(
        err instanceof Error ? err.message : 'No se pudo actualizar estado.',
      );
    }
  };

  const handleSwitchTeam = async (nextTeam: TeamId) => {
    if (!room || !user) return;
    soundEngine.play('tile');
    try {
      await toggleRoomReadyOrTeam(room.roomPin, user.uid, { team: nextTeam });
    } catch (err) {
      setRoomActionError(
        err instanceof Error ? err.message : 'No se pudo cambiar de equipo.',
      );
    }
  };

  const handleKickPlayer = async (targetUid: string) => {
    if (!room || !isHost) return;
    soundEngine.play('undo');
    try {
      await kickRoomPlayer(room.roomPin, targetUid);
    } catch (err) {
      setRoomActionError(
        err instanceof Error ? err.message : 'No se pudo expulsar al jugador.',
      );
    }
  };

  const handleSendChat = async () => {
    if (!room || !user || !chatInput.trim() || chatBusy) return;
    const cleanName =
      myPlayer?.displayName ||
      profile?.displayName ||
      user.displayName ||
      'Concursante';
    setChatBusy(true);
    try {
      await sendRoomChatMessage(
        room.roomPin,
        user.uid,
        cleanName,
        myPlayer?.avatarColor ?? avatarColor,
        chatInput,
      );
      setChatInput('');
      soundEngine.play('tick');
    } catch (err) {
      setRoomActionError(
        err instanceof Error ? err.message : 'No se pudo enviar el mensaje.',
      );
    } finally {
      setChatBusy(false);
    }
  };

  const handleSendReaction = async (
    emoji: string,
    soundCue?: ReactionSoundCue,
  ) => {
    if (!room || !user) return;
    if (soundCue) {
      soundEngine.play(soundCue);
    } else {
      soundEngine.play('tick');
    }
    const cleanName =
      myPlayer?.displayName ||
      profile?.displayName ||
      user.displayName ||
      'Concursante';
    await sendRoomReaction(room.roomPin, user.uid, cleanName, emoji, soundCue);
  };

  const handleExtendTimer = async () => {
    if (!room || !isHost) return;
    soundEngine.play('wildcard');
    setRoomActionError(null);
    try {
      await extendRoomRoundTimer(room.roomPin);
    } catch (err) {
      soundEngine.play('error');
      setRoomActionError(
        err instanceof Error ? err.message : 'No se pudo añadir +15s.',
      );
    }
  };

  const handleHostStartRound = async (roundIdx: number) => {
    if (!room || !isHost) return;
    setRoomActionError(null);
    setBusyAction(true);
    try {
      await startNextRoomRound(room, roundIdx);
    } catch (err) {
      soundEngine.play('error');
      setRoomActionError(
        err instanceof Error ? err.message : 'No se pudo iniciar la ronda.',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleHostForceFinalize = async () => {
    if (!room || !isHost) return;
    setRoomActionError(null);
    setBusyAction(true);
    try {
      await finalizeRoomRound(
        room,
        players,
        hostSubs,
        room.speedBonusEnabled ?? true,
      );
    } catch (err) {
      soundEngine.play('error');
      setRoomActionError(
        err instanceof Error ? err.message : 'No se pudo cerrar la ronda.',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleHostFinishMatch = async () => {
    if (!room || !isHost) return;
    setBusyAction(true);
    try {
      await finishMultiplayerMatch(room.roomPin);
    } catch (err) {
      soundEngine.play('error');
      setRoomActionError(
        err instanceof Error ? err.message : 'No se pudo finalizar.',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleHostRematch = async () => {
    if (!room || !isHost) return;
    setBusyAction(true);
    setRoomActionError(null);
    try {
      syncedFinishRef.current = null;
      await rematchMultiplayerRoom(room.roomPin);
      soundEngine.play('levelUp');
    } catch (err) {
      soundEngine.play('error');
      setRoomActionError(
        err instanceof Error ? err.message : 'No se pudo abrir la revancha.',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleHostUpdateConfig = async (patch: {
    formatMode?: MultiplayerFormatMode;
    totalRounds?: number;
    cifrasSeconds?: number;
    letrasSeconds?: number;
    teamMode?: boolean;
    doubleFinalRound?: boolean;
    speedBonusEnabled?: boolean;
  }) => {
    if (!room || !isHost || room.status !== 'lobby') return;
    soundEngine.play('tile');
    setRoomActionError(null);
    try {
      await updateMultiplayerRoomConfig(room.roomPin, patch);
    } catch (err) {
      soundEngine.play('error');
      setRoomActionError(
        err instanceof Error ? err.message : 'No se pudo actualizar el modo.',
      );
    }
  };

  // Interactive Cifras Actions
  const handleSelectCifrasTile = (tileId: string) => {
    if (!room || room.status !== 'playing' || mySubmission) return;
    const tile = cifrasTiles.find((t) => t.id === tileId && !t.used);
    if (!tile) return;
    setCifrasWarning(null);
    if (selectedTileA === null) {
      soundEngine.play('tick');
      setSelectedTileA(tileId);
      return;
    }
    if (selectedTileA === tileId) {
      soundEngine.play('tick');
      setSelectedTileA(null);
      setSelectedOp(null);
      return;
    }
    if (selectedOp === null) {
      soundEngine.play('tick');
      setSelectedTileA(tileId);
      return;
    }
    const tileA = cifrasTiles.find((t) => t.id === selectedTileA);
    if (!tileA) return;
    const evalRes = evaluateCifrasOperation(tileA.val, selectedOp, tile.val);
    if (!evalRes.ok) {
      soundEngine.play('error');
      setCifrasWarning(evalRes.reason);
      setSelectedOp(null);
      return;
    }
    soundEngine.play('tile');
    const resId = `res_${Date.now()}_${cifrasSteps.length}`;
    const stepText = `${tileA.val} ${formatOpSymbol(selectedOp)} ${tile.val} = ${evalRes.result}`;
    setCifrasTiles((prev) => [
      ...prev.map((t) =>
        t.id === tileA.id || t.id === tile.id ? { ...t, used: true } : t,
      ),
      { id: resId, val: evalRes.result, isOriginal: false, used: false },
    ]);
    setCifrasSteps((prev) => [
      ...prev,
      {
        id: resId,
        a: tileA.val,
        op: selectedOp,
        b: tile.val,
        result: evalRes.result,
        tileAId: tileA.id,
        tileBId: tile.id,
        resultTileId: resId,
        text: stepText,
      },
    ]);
    setSelectedTileA(null);
    setSelectedOp(null);
  };

  const handleUndoCifras = () => {
    if (cifrasSteps.length === 0 || mySubmission) return;
    soundEngine.play('undo');
    const last = cifrasSteps[cifrasSteps.length - 1];
    setCifrasSteps((prev) => prev.slice(0, -1));
    setCifrasTiles((prev) =>
      prev
        .filter((t) => t.id !== last.resultTileId)
        .map((t) =>
          t.id === last.tileAId || t.id === last.tileBId
            ? { ...t, used: false }
            : t,
        ),
    );
    setSelectedTileA(null);
    setSelectedOp(null);
  };

  const handleResetCifras = () => {
    if (!room || mySubmission) return;
    soundEngine.play('undo');
    setCifrasSteps([]);
    setSelectedTileA(null);
    setSelectedOp(null);
    setCifrasWarning(null);
    setCifrasTiles((prev) =>
      prev.filter((t) => t.isOriginal).map((t) => ({ ...t, used: false })),
    );
  };

  // Interactive Letras Actions
  const handlePickLetrasTile = useCallback(
    (tileId: string) => {
      if (!room || room.status !== 'playing' || mySubmission) return;
      const tile = letrasTiles.find((t) => t.id === tileId && !t.used);
      if (!tile || selectedLetterIds.length >= 10) return;
      soundEngine.play('tile');
      setLetrasWarning(null);
      setLetrasTiles((prev) =>
        prev.map((t) => (t.id === tileId ? { ...t, used: true } : t)),
      );
      setSelectedLetterIds((prev) => [...prev, tileId]);
    },
    [room, mySubmission, letrasTiles, selectedLetterIds.length],
  );

  const handleRemoveLastLetter = useCallback(() => {
    if (selectedLetterIds.length === 0 || mySubmission) return;
    soundEngine.play('undo');
    const lastId = selectedLetterIds[selectedLetterIds.length - 1];
    setSelectedLetterIds((prev) => prev.slice(0, -1));
    setLetrasTiles((prev) =>
      prev.map((t) => (t.id === lastId ? { ...t, used: false } : t)),
    );
  }, [selectedLetterIds, mySubmission]);

  const handleResetLetras = () => {
    if (mySubmission) return;
    soundEngine.play('undo');
    setSelectedLetterIds([]);
    setLetrasWarning(null);
    setLetrasTiles((prev) => prev.map((t) => ({ ...t, used: false })));
  };

  const handleShuffleLetras = useCallback(() => {
    if (mySubmission) return;
    soundEngine.play('tick');
    setLetrasTiles((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
  }, [mySubmission]);

  const handleLockInAnswer = async () => {
    if (!room || !user || room.status !== 'playing' || mySubmission || submitting) {
      return;
    }
    setSubmitting(true);
    setRoomActionError(null);
    setLetrasWarning(null);
    const syncedNow = Date.now() + clockOffsetMs;
    const elapsedMs = Math.max(0, syncedNow - room.roundStartedAtMs);

    try {
      if (room.roundPhase === 'cifras') {
        const val = bestReachedCifras?.val ?? 0;
        const diff = bestReachedCifras?.diff ?? 9999;
        const scored = scoreCifrasDifference(diff);
        soundEngine.finishRoundTrackNaturally();
        soundEngine.play(diff === 0 ? 'exact' : 'win');
        await submitPlayerAnswer({
          room,
          uid: user.uid,
          answer: String(val),
          numericValue: val,
          points: scored.points,
          detail: scored.label,
          elapsedMs,
        });
      } else {
        if (currentWord.length < 2) {
          soundEngine.play('error');
          setLetrasWarning('Forma una palabra de al menos 2 letras antes de enviarla.');
          setSubmitting(false);
          return;
        }
        const rack = letrasTiles.map((t) => t.letter);
        const apiRes = await verifyWordViaApi(currentWord, rack);
        let valid = false;
        let reason = '';
        if (apiRes.ok) {
          valid = apiRes.valid;
          reason = apiRes.reason;
        } else {
          await dictionaryEngine.ensureLoaded();
          const check = dictionaryEngine.validateWord(currentWord);
          valid = check.valid;
          reason = check.detail;
        }
        const pts = valid ? currentWord.length : 0;
        soundEngine.finishRoundTrackNaturally();
        soundEngine.play(valid ? (pts >= 8 ? 'exact' : 'wordHit') : 'error');
        await submitPlayerAnswer({
          room,
          uid: user.uid,
          answer: currentWord,
          numericValue: pts,
          points: pts,
          detail: reason.slice(0, 140),
          elapsedMs,
        });
      }
    } catch (err) {
      soundEngine.play('error');
      setRoomActionError(
        err instanceof Error ? err.message : 'Error al enviar tu respuesta.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Keyboard shortcuts for active multiplayer Letras round
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!room || room.status !== 'playing' || mySubmission) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (room.roundPhase === 'letras') {
        if (e.key === 'Backspace') {
          e.preventDefault();
          handleRemoveLastLetter();
          return;
        }
        if (e.key === ' ') {
          e.preventDefault();
          handleShuffleLetras();
          return;
        }
        const ch = normalizeWord(e.key);
        if (/^[A-ZÑ]$/.test(ch)) {
          const tile = letrasTiles.find((t) => !t.used && t.letter === ch);
          if (tile) {
            e.preventDefault();
            handlePickLetrasTile(tile.id);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    room,
    mySubmission,
    letrasTiles,
    handleRemoveLastLetter,
    handleShuffleLetras,
    handlePickLetrasTile,
  ]);

  if (!user || !isVerified) {
    return (
      <div className="max-w-3xl mx-auto py-4">
        <div className="bg-[#0F1B33] border border-cyan-500/35 rounded-2xl p-6 space-y-5">
          <div className="flex items-start gap-3">
            <Users className="w-7 h-7 text-cyan-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-xl font-extrabold text-white">
                Salas Multijugador entre Dispositivos
              </h2>
              <p className="text-sm text-slate-300 mt-1">
                Inicia sesión con tu cuenta para crear salas con PIN de 6 dígitos, invitación por QR, juego por equipos, chat en vivo y marcadores sincronizados.
              </p>
            </div>
          </div>
          <AuthPanel />
        </div>
      </div>
    );
  }

  // ==================== HUB: CREATE / JOIN / PUBLIC DIRECTORY ====================
  if (!activePin || !room) {
    return (
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Create Room Card */}
          <div className="bg-[#0F1B33] border border-cyan-500/35 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Crown className="w-6 h-6 text-amber-400" />
                <h2 className="text-xl font-extrabold text-white">
                  Crear sala nueva
                </h2>
              </div>
              <span className="text-[11px] font-mono font-bold uppercase px-2.5 py-1 rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                Anfitrión
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Tu nombre en plató
                </label>
                <input
                  type="text"
                  value={nickname}
                  maxLength={32}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="Tu apodo"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 outline-none text-sm text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Nombre de la sala
                </label>
                <input
                  type="text"
                  value={roomTitle}
                  maxLength={50}
                  onChange={(e) => setRoomTitle(e.target.value)}
                  placeholder="Copa de Cifras y Letras"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 outline-none text-sm text-white"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Color de distintivo
              </label>
              <div className="flex items-center gap-2">
                {AVATAR_COLOR_LIST.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAvatarColor(c)}
                    className={`w-9 h-9 rounded-xl ${COLOR_BADGES[c].solid} border-2 transition-transform cursor-pointer ${
                      avatarColor === c
                        ? 'border-white scale-110'
                        : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>
            </div>

            {/* Agile 1-click Mode Presets */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  Modos rápidos (1 clic)
                </label>
                <span className="text-[11px] text-slate-400">
                  Pulsa para aplicar o lanza directo
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {MP_MODE_PRESETS.map((preset) => {
                  const isActive =
                    formatMode === preset.formatMode &&
                    totalRounds === preset.totalRounds &&
                    cifrasSec === preset.cifrasSeconds &&
                    letrasSec === preset.letrasSeconds &&
                    teamMode === preset.teamMode &&
                    doubleFinalRound === preset.doubleFinalRound;
                  return (
                    <div
                      key={preset.id}
                      className={`rounded-xl border p-2.5 flex flex-col justify-between gap-2 transition-colors ${
                        isActive
                          ? 'bg-cyan-500/15 border-cyan-400 text-white shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                          : 'bg-slate-950/75 border-slate-800 hover:border-slate-600 text-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => applyModePreset(preset)}
                        className="text-left cursor-pointer"
                      >
                        <div className="text-xs font-extrabold text-white">
                          {preset.label}
                        </div>
                        <div className="text-[10px] text-slate-400 leading-tight mt-0.5">
                          {preset.subtitle}
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleCreateRoom(preset)}
                        className="w-full min-h-[28px] px-2 rounded-lg bg-amber-400/20 hover:bg-amber-400 hover:text-slate-950 text-amber-300 font-bold text-[10px] uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        Crear ya
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Format selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Formato de pruebas
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['alterno', 'cifras', 'letras'] as MultiplayerFormatMode[]).map(
                  (fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => {
                        soundEngine.play('tick');
                        setFormatMode(fmt);
                      }}
                      className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        formatMode === fmt
                          ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                          : 'bg-slate-950/70 text-slate-300 border-slate-700 hover:border-cyan-500/40'
                      }`}
                    >
                      {FORMAT_LABELS[fmt]}
                    </button>
                  ),
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold uppercase text-slate-400">
                  Rondas
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {[4, 6, 8, 10, 12].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        soundEngine.play('tick');
                        setTotalRounds(r);
                      }}
                      className={`min-h-[36px] rounded-lg border font-mono text-xs font-bold cursor-pointer ${
                        totalRounds === r
                          ? 'bg-amber-400 text-slate-950 border-amber-300'
                          : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-amber-400/50'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold uppercase text-slate-400">
                    Cifras (s)
                  </label>
                  <div className="grid grid-cols-4 gap-1">
                    {[25, 30, 40, 45].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          soundEngine.play('tick');
                          setCifrasSec(s);
                        }}
                        className={`min-h-[36px] rounded-lg border font-mono text-xs font-bold cursor-pointer ${
                          cifrasSec === s
                            ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                            : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-cyan-400/50'
                        }`}
                      >
                        {s}s
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold uppercase text-slate-400">
                    Letras (s)
                  </label>
                  <div className="grid grid-cols-4 gap-1">
                    {[20, 30, 40, 50].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          soundEngine.play('tick');
                          setLetrasSec(s);
                        }}
                        className={`min-h-[36px] rounded-lg border font-mono text-xs font-bold cursor-pointer ${
                          letrasSec === s
                            ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                            : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-cyan-400/50'
                        }`}
                      >
                        {s}s
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Extra competitive options */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <label className="flex items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 cursor-pointer">
                <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-cyan-400" />
                  Sala pública (directorio)
                </span>
                <input
                  type="checkbox"
                  checked={isPublicRoom}
                  onChange={(e) => setIsPublicRoom(e.target.checked)}
                  className="w-4 h-4 accent-cyan-400"
                />
              </label>

              <label className="flex items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 cursor-pointer">
                <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-sky-400" />
                  Equipos Azul vs Rojo
                </span>
                <input
                  type="checkbox"
                  checked={teamMode}
                  onChange={(e) => setTeamMode(e.target.checked)}
                  className="w-4 h-4 accent-cyan-400"
                />
              </label>

              <label className="flex items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 cursor-pointer">
                <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-amber-400" />
                  Ronda Final ×2 puntos
                </span>
                <input
                  type="checkbox"
                  checked={doubleFinalRound}
                  onChange={(e) => setDoubleFinalRound(e.target.checked)}
                  className="w-4 h-4 accent-amber-400"
                />
              </label>

              <label className="flex items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 cursor-pointer">
                <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-emerald-400" />
                  Bonus de rapidez
                </span>
                <input
                  type="checkbox"
                  checked={speedBonusEnabled}
                  onChange={(e) => setSpeedBonusEnabled(e.target.checked)}
                  className="w-4 h-4 accent-emerald-400"
                />
              </label>
            </div>

            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handleCreateRoom()}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-extrabold text-sm uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Crear sala y obtener PIN</span>
            </button>
          </div>

          {/* Join by PIN + Public Directory */}
          <div className="bg-[#0F1B33] border border-emerald-500/35 rounded-2xl p-6 space-y-5 flex flex-col">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <Hash className="w-6 h-6 text-emerald-400" />
                <h2 className="text-xl font-extrabold text-white">
                  Unirse con PIN o directorio
                </h2>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={joinPin}
                  onChange={(e) =>
                    setJoinPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleJoinRoomByPin();
                    }
                  }}
                  placeholder="PIN de 6 dígitos (ej: 482910)"
                  className="flex-1 min-h-[48px] px-4 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-400 outline-none font-mono font-extrabold text-lg tracking-widest text-amber-300 text-center sm:text-left"
                />
                <button
                  type="button"
                  disabled={busyAction || joinPin.length !== 6}
                  onClick={() => void handleJoinRoomByPin()}
                  className="min-h-[48px] px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 font-extrabold text-sm uppercase tracking-wide whitespace-nowrap flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Users className="w-4 h-4" />
                  <span>Entrar</span>
                </button>
              </div>
            </div>

            {hubError && (
              <div className="text-xs font-medium text-rose-200 bg-rose-950/50 border border-rose-500/40 rounded-xl px-3.5 py-2.5">
                {hubError}
              </div>
            )}

            {/* Live Public Rooms Directory */}
            <div className="flex-1 flex flex-col gap-2.5 pt-3 border-t border-slate-800/80">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5" />
                  <span>Salas públicas activas ({publicRooms.length})</span>
                </span>
                <button
                  type="button"
                  onClick={() => void refreshPublicRooms()}
                  disabled={loadingRooms}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`}
                  />
                  <span>Actualizar</span>
                </button>
              </div>

              {publicRooms.length === 0 ? (
                <div className="flex-1 min-h-[140px] rounded-xl bg-slate-950/60 border border-slate-800/80 flex flex-col items-center justify-center text-center p-4 text-xs text-slate-400">
                  No hay salas públicas abiertas ahora mismo. ¡Crea una en el panel izquierdo y compártela con QR o PIN!
                </div>
              ) : (
                <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                  {publicRooms.map((r) => (
                    <div
                      key={r.roomPin}
                      className="rounded-xl bg-slate-950/80 border border-slate-800 hover:border-cyan-500/50 p-3 flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-white truncate">
                            {r.title}
                          </span>
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            PIN {r.roomPin}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                          <span>Host: {r.hostName}</span>
                          <span>·</span>
                          <span>{FORMAT_LABELS[r.formatMode]}</span>
                          <span>·</span>
                          <span>{r.playerCount} jug.</span>
                          {r.teamMode && <span>· Equipos</span>}
                          {r.doubleFinalRound && <span>· ×2 Final</span>}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleJoinRoomByPin(r.roomPin)}
                        className="min-h-[38px] px-3.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-xs whitespace-nowrap cursor-pointer shrink-0"
                      >
                        Unirse
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isFinalRoundDoubled =
    Boolean(room.doubleFinalRound) &&
    room.roundIndex >= room.totalRounds - 1;

  // ==================== INSIDE ROOM ====================
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Room Header Bar with PIN, QR Invite, Audio Controls & Leave */}
      <div className="bg-[#0F1B33] border border-cyan-500/40 rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                {FORMAT_LABELS[room.formatMode ?? 'alterno']}
              </span>
              {room.teamMode && (
                <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                  Azul vs Rojo
                </span>
              )}
              {room.doubleFinalRound && (
                <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  ×2 Final
                </span>
              )}
              {isLowCpu && (
                <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Modo Chromebook
                </span>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white truncate">
              {room.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* PIN Copy */}
            <button
              type="button"
              onClick={() => void handleCopyPin()}
              className="inline-flex items-center gap-2 min-h-[42px] px-3.5 rounded-xl bg-slate-950 border border-amber-400/50 text-amber-300 font-mono font-extrabold text-base tracking-widest cursor-pointer"
              title="Copiar PIN de sala"
            >
              <span>{room.roomPin}</span>
              {copiedPin ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>

            {/* Invite Link Copy */}
            <button
              type="button"
              onClick={() => void handleCopyInviteLink()}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-cyan-200 cursor-pointer"
            >
              {copiedLink ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Link2 className="w-4 h-4 text-cyan-400" />
              )}
              <span className="hidden sm:inline">
                {copiedLink ? 'Enlace copiado' : 'Enlace'}
              </span>
            </button>

            {/* QR Toggle */}
            <button
              type="button"
              onClick={() => setShowQrModal((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                showQrModal
                  ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                  : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
              }`}
              title="Mostrar código QR para móvil"
            >
              <QrCode className="w-4 h-4" />
              <span className="hidden sm:inline">QR</span>
            </button>

            {/* MP3 Audio Strip */}
            <button
              type="button"
              onClick={handleToggleCabecera}
              className={`inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                cabeceraPlaying
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-amber-300'
              }`}
              title="Reproducir/detener sintonía Cabecera TV (MP3)"
            >
              <Music className="w-4 h-4" />
              <span className="hidden md:inline">
                {cabeceraPlaying ? 'Parar TV' : 'Cabecera'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => soundEngine.play('gong')}
              className="inline-flex items-center gap-1 min-h-[42px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
              title="Probar Gong (MP3)"
            >
              <span>🔔</span>
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border cursor-pointer ${
                audioMuted
                  ? 'bg-rose-950/60 border-rose-500/50 text-rose-300'
                  : 'bg-slate-900 border-slate-700 text-emerald-300'
              }`}
              title={audioMuted ? 'Activar sonido' : 'Silenciar plató'}
              aria-label={audioMuted ? 'Activar sonido' : 'Silenciar plató'}
            >
              {audioMuted ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>

            {isHost || isHostedRoom ? (
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleCloseRoom()}
                title="Las salas creadas solo se pueden abandonar cerrando la sala"
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-rose-600/85 hover:bg-rose-500 border border-rose-400/70 text-xs font-extrabold text-white shadow-[0_0_14px_rgba(244,63,94,0.28)] cursor-pointer disabled:opacity-60"
              >
                <LogOut className="w-4 h-4" />
                <span>{busyAction ? 'Cerrando…' : 'Cerrar sala'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleLeaveRoom()}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/40 text-xs font-bold text-rose-200 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Salir</span>
              </button>
            )}
          </div>
        </div>

        {/* Inline QR Card when toggled */}
        {showQrModal && (
          <div className="bg-slate-950/90 border border-cyan-500/40 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Código QR para entrar en la sala ${room.roomPin}`}
                className="w-36 h-36 rounded-xl border-4 border-white shrink-0"
              />
            ) : (
              <div className="w-36 h-36 rounded-xl bg-slate-900 flex items-center justify-center text-xs text-slate-400">
                Generando QR…
              </div>
            )}
            <div className="space-y-1.5 text-center sm:text-left">
              <div className="text-sm font-bold text-white">
                Escanea desde otro móvil o Chromebook
              </div>
              <p className="text-xs text-slate-300">
                Abre la cámara en otro dispositivo para entrar directamente al plató con el PIN{' '}
                <strong className="text-amber-300 font-mono">{room.roomPin}</strong>.
              </p>
            </div>
          </div>
        )}

        {roomActionError && (
          <div className="text-xs font-medium text-rose-200 bg-rose-950/50 border border-rose-500/40 rounded-xl px-3.5 py-2">
            {roomActionError}
          </div>
        )}
      </div>

      {/* Team Scoreboard Banner if teamMode */}
      {room.teamMode && (
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-gradient-to-r from-sky-950/70 to-slate-900 border border-sky-400/50 p-3.5 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                Equipo Azul ({teamTotals.teamA.length})
              </div>
              <div className="text-xs text-slate-400 truncate max-w-[180px]">
                {teamTotals.teamA.map((p) => p.displayName).join(', ') || 'Sin jugadores'}
              </div>
            </div>
            <div className="text-2xl font-mono font-black text-sky-300 tabular-nums">
              {teamTotals.scoreA}
            </div>
          </div>
          <div className="rounded-2xl bg-gradient-to-r from-rose-950/70 to-slate-900 border border-rose-400/50 p-3.5 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
                Equipo Rojo ({teamTotals.teamB.length})
              </div>
              <div className="text-xs text-slate-400 truncate max-w-[180px]">
                {teamTotals.teamB.map((p) => p.displayName).join(', ') || 'Sin jugadores'}
              </div>
            </div>
            <div className="text-2xl font-mono font-black text-rose-300 tabular-nums">
              {teamTotals.scoreB}
            </div>
          </div>
        </div>
      )}

      {/* ==================== LOBBY ==================== */}
      {room.status === 'lobby' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-[#0F1B33] border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-extrabold text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-cyan-400" />
                <span>Concursantes en el plató ({players.length})</span>
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {room.teamMode && (
                  <div className="inline-flex rounded-xl bg-slate-950 p-1 border border-slate-800">
                    <button
                      type="button"
                      onClick={() => void handleSwitchTeam('A')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                        myPlayer?.team !== 'B'
                          ? 'bg-sky-500 text-slate-950'
                          : 'text-slate-300'
                      }`}
                    >
                      Equipo Azul
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSwitchTeam('B')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                        myPlayer?.team === 'B'
                          ? 'bg-rose-500 text-slate-950'
                          : 'text-slate-300'
                      }`}
                    >
                      Equipo Rojo
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleToggleReady()}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl border text-xs font-bold cursor-pointer ${
                    myPlayer?.ready
                      ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
                  }`}
                >
                  <UserCheck className="w-4 h-4" />
                  <span>{myPlayer?.ready ? 'Listo ✓' : 'Marcar Listo'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {players.map((p) => {
                const badge = COLOR_BADGES[p.avatarColor] ?? COLOR_BADGES.cyan;
                return (
                  <div
                    key={p.uid}
                    className={`rounded-xl border ${badge.border} ${badge.bg} px-3.5 py-2.5 flex items-center justify-between gap-2`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-full ${badge.solid} text-slate-950 font-black text-sm flex items-center justify-center shrink-0`}
                      >
                        {p.displayName.charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-sm text-white truncate">
                            {p.displayName}
                          </span>
                          {p.uid === room.hostUid && (
                            <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-300 flex items-center gap-1.5">
                          <span>
                            {p.ready ? 'Preparado' : 'Esperando'}
                          </span>
                          {room.teamMode && (
                            <span
                              className={
                                p.team === 'B' ? 'text-rose-300' : 'text-sky-300'
                              }
                            >
                              · {p.team === 'B' ? 'Rojo' : 'Azul'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {isHost && p.uid !== user.uid && (
                      <button
                        type="button"
                        onClick={() => void handleKickPlayer(p.uid)}
                        className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 border border-rose-500/40 cursor-pointer"
                        title={`Retirar a ${p.displayName}`}
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {isHost && (
              <div className="bg-slate-950/75 border border-cyan-500/30 rounded-xl p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-cyan-300">
                    Ajuste ágil de modo en sala
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {MP_MODE_PRESETS.map((p) => {
                      const activePreset =
                        (room.formatMode ?? 'alterno') === p.formatMode &&
                        room.totalRounds === p.totalRounds &&
                        Boolean(room.teamMode) === p.teamMode &&
                        Boolean(room.doubleFinalRound) === p.doubleFinalRound;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            void handleHostUpdateConfig({
                              formatMode: p.formatMode,
                              totalRounds: p.totalRounds,
                              cifrasSeconds: p.cifrasSeconds,
                              letrasSeconds: p.letrasSeconds,
                              teamMode: p.teamMode,
                              doubleFinalRound: p.doubleFinalRound,
                              speedBonusEnabled: p.speedBonusEnabled,
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                            activePreset
                              ? 'bg-amber-400 text-slate-950 border-amber-300'
                              : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {(['alterno', 'cifras', 'letras'] as MultiplayerFormatMode[]).map(
                    (fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => void handleHostUpdateConfig({ formatMode: fmt })}
                        className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                          (room.formatMode ?? 'alterno') === fmt
                            ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                            : 'bg-slate-900 text-slate-300 border-slate-700'
                        }`}
                      >
                        {FORMAT_LABELS[fmt]}
                      </button>
                    ),
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void handleHostUpdateConfig({ teamMode: !room.teamMode })
                    }
                    className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                      room.teamMode
                        ? 'bg-sky-500 text-slate-950 border-sky-300'
                        : 'bg-slate-900 text-slate-300 border-slate-700'
                    }`}
                  >
                    Equipos {room.teamMode ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleHostUpdateConfig({
                        doubleFinalRound: !room.doubleFinalRound,
                      })
                    }
                    className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                      room.doubleFinalRound
                        ? 'bg-amber-500 text-slate-950 border-amber-300'
                        : 'bg-slate-900 text-slate-300 border-slate-700'
                    }`}
                  >
                    Final ×2 {room.doubleFinalRound ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-400">
                {room.totalRounds} rondas · {room.cifrasSeconds}s Cifras ·{' '}
                {room.letrasSeconds}s Letras
              </div>
              {isHost ? (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleHostStartRound(0)}
                  className="inline-flex items-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm uppercase tracking-wide cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>Iniciar Ronda 1</span>
                </button>
              ) : (
                <div className="text-xs font-semibold text-cyan-300">
                  Esperando a que {room.hostName} dé comienzo al programa…
                </div>
              )}
            </div>
          </div>

          {/* Live Chat + Reactions Panel */}
          <div className="bg-[#0F1B33] border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4" />
                <span>Chat y reacciones</span>
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_REACTIONS.map((rx) => (
                <button
                  key={rx.emoji}
                  type="button"
                  onClick={() => void handleSendReaction(rx.emoji, rx.soundCue)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-sm cursor-pointer"
                  title={rx.label}
                >
                  {rx.emoji}
                </button>
              ))}
            </div>

            {(room.reactions?.length ?? 0) > 0 && (
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(room.reactions ?? []).slice(-6).map((r) => (
                  <span
                    key={r.id}
                    className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-200"
                  >
                    {r.emoji} {r.displayName.split(' ')[0]}
                  </span>
                ))}
              </div>
            )}

            <div className="flex-1 min-h-[160px] max-h-[240px] overflow-y-auto space-y-1.5 bg-slate-950/70 border border-slate-800/80 rounded-xl p-2.5">
              {(room.chat ?? []).map((msg) => (
                <div
                  key={msg.id}
                  className={`text-xs leading-snug ${
                    msg.system ? 'text-amber-300 italic' : 'text-slate-200'
                  }`}
                >
                  {!msg.system && (
                    <strong className="text-cyan-300 mr-1">
                      {msg.displayName}:
                    </strong>
                  )}
                  <span>{msg.text}</span>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                maxLength={140}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSendChat();
                  }
                }}
                placeholder="Escribe al plató…"
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                disabled={chatBusy || !chatInput.trim()}
                onClick={() => void handleSendChat()}
                className="min-h-[40px] px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-bold cursor-pointer"
                aria-label="Enviar mensaje"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== PLAYING ==================== */}
      {room.status === 'playing' && (() => {
        const mpClimaxThreshold = room.roundPhase === 'letras' ? 5 : 4;
        return (
        <div
          className={`space-y-4 ${getCountdownClimaxStageClass({
            active: !mySubmission,
            timeLeft,
            configuredTime:
              room.roundPhase === 'cifras'
                ? room.cifrasSeconds
                : room.letrasSeconds,
            phase: room.roundPhase,
            enabled: settings?.climaxFlashFinal5sEnabled ?? true,
            reducedMotion: Boolean(
              prefersReducedMotion || settings?.reducedMotion,
            ),
          })}`}
        >
          <CountdownClimaxOverlay
            active={!mySubmission}
            timeLeft={timeLeft}
            configuredTime={
              room.roundPhase === 'cifras'
                ? room.cifrasSeconds
                : room.letrasSeconds
            }
            phase={room.roundPhase}
            enabled={settings?.climaxFlashFinal5sEnabled ?? true}
          />
          <div className="broadcast-card bg-[#0F1B33] border border-cyan-500/40 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-mono font-bold uppercase tracking-widest text-cyan-300">
                  Ronda {room.roundIndex + 1} / {room.totalRounds} ·{' '}
                  {room.roundPhase === 'cifras' ? 'Cifras' : 'Letras'}
                </span>
                {isFinalRoundDoubled && (
                  <span className="text-[11px] font-mono font-black uppercase px-2 py-0.5 rounded bg-amber-400 text-slate-950">
                    ×2 Puntos Finales
                  </span>
                )}
              </div>
              {room.roundPhase === 'cifras' ? (
                <div className="text-4xl sm:text-5xl font-mono font-black text-amber-400 tabular-nums">
                  {room.target}
                </div>
              ) : (
                <div className="text-lg sm:text-xl font-bold text-white">
                  Atril de {room.letters.length} letras
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <motion.div
                key={timeLeft <= mpClimaxThreshold && !mySubmission ? `mp_tick_${timeLeft}` : 'mp_steady'}
                initial={
                  timeLeft <= mpClimaxThreshold &&
                  timeLeft > 0 &&
                  !mySubmission &&
                  (settings?.climaxFlashFinal5sEnabled ?? true) &&
                  !prefersReducedMotion
                    ? { scale: 1.45, rotate: -4 }
                    : false
                }
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 480, damping: 14 }}
                className={`px-4 py-2 rounded-2xl border font-mono font-black text-3xl tabular-nums flex items-center gap-2 ${
                  timeLeft <= mpClimaxThreshold && !mySubmission
                    ? 'bg-rose-600/80 border-amber-300 text-white shadow-[0_0_26px_rgba(244,63,94,0.85)]'
                    : timeLeft <= 10
                      ? 'bg-rose-950/70 border-rose-400 text-rose-300'
                      : 'bg-slate-950/80 border-cyan-500/40 text-cyan-300'
                }`}
              >
                <Clock className="w-5 h-5" />
                <span>{timeLeft}s</span>
              </motion.div>

              {isHost && (
                <>
                  <button
                    type="button"
                    disabled={(room.extensionsUsed ?? 0) >= 2}
                    onClick={() => void handleExtendTimer()}
                    className="min-h-[44px] px-3.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-400/50 text-amber-200 font-bold text-xs cursor-pointer"
                  >
                    +15s ({2 - (room.extensionsUsed ?? 0)})
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleHostForceFinalize()}
                    className="min-h-[44px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 font-extrabold text-xs uppercase cursor-pointer"
                  >
                    Cerrar ronda
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Answered Status Strip + Live Reaction Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0F1B33]/90 border border-slate-800 rounded-xl px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-400">
                Respuestas:
              </span>
              {players.map((p) => {
                const done = answeredUids.includes(p.uid);
                return (
                  <span
                    key={p.uid}
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold border ${
                      done
                        ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    {done && <CheckCircle2 className="w-3 h-3" />}
                    <span>{p.displayName}</span>
                  </span>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              {QUICK_REACTIONS.slice(0, 4).map((rx) => (
                <button
                  key={rx.emoji}
                  type="button"
                  onClick={() => void handleSendReaction(rx.emoji, rx.soundCue)}
                  className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sm cursor-pointer"
                >
                  {rx.emoji}
                </button>
              ))}
              {!limitReactions &&
                (room.reactions ?? []).slice(-2).map((r) => (
                  <motion.span
                    key={r.id}
                    initial={prefersReducedMotion ? undefined : { scale: 0.7 }}
                    animate={prefersReducedMotion ? undefined : { scale: 1 }}
                    className="text-xs px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-200"
                  >
                    {r.emoji}
                  </motion.span>
                ))}
            </div>
          </div>

          {/* Interactive Board */}
          <div className="bg-[#0F1B33] border border-cyan-500/35 rounded-2xl p-5 space-y-5">
            {mySubmission ? (
              <div className="py-8 flex flex-col items-center justify-center text-center gap-3">
                <CheckCircle2 className="w-12 h-12 text-emerald-400" />
                <h3 className="text-2xl font-extrabold text-white">
                  ¡Respuesta fijada: {mySubmission.answer}!
                </h3>
                <p className="text-sm text-slate-300">
                  {mySubmission.detail} · Esperando a que terminen los demás concursantes.
                </p>
              </div>
            ) : room.roundPhase === 'cifras' ? (
              <div className="space-y-4">
                <div className="flex flex-wrap justify-center gap-2.5">
                  {cifrasTiles.map((tile) => {
                    if (tile.used) return null;
                    const sel = selectedTileA === tile.id;
                    return (
                      <button
                        key={tile.id}
                        type="button"
                        onClick={() => handleSelectCifrasTile(tile.id)}
                        className={`min-w-[64px] h-14 px-3.5 rounded-xl font-mono font-extrabold text-xl text-white tabular-nums cursor-pointer ${
                          sel
                            ? 'game-tile-selected'
                            : !tile.isOriginal
                              ? 'game-tile-result'
                              : 'game-tile'
                        }`}
                      >
                        {tile.val}
                      </button>
                    );
                  })}
                </div>

                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="font-mono text-sm text-cyan-300 font-bold">
                    {selectedTileA
                      ? `${cifrasTiles.find((t) => t.id === selectedTileA)?.val ?? ''} ${selectedOp ? formatOpSymbol(selectedOp) : ''}`
                      : bestReachedCifras
                        ? `Mejor actual: ${bestReachedCifras.val} (dif. ${bestReachedCifras.diff})`
                        : 'Selecciona una ficha'}
                  </div>
                  <div className="flex items-center gap-2">
                    {(['+', '-', '*', '/'] as CifrasOperator[]).map((op) => (
                      <button
                        key={op}
                        type="button"
                        disabled={selectedTileA === null}
                        onClick={() => {
                          soundEngine.play('tick');
                          setSelectedOp(op);
                        }}
                        className={`w-11 h-11 rounded-xl font-mono font-extrabold text-lg border cursor-pointer disabled:opacity-40 ${
                          selectedOp === op
                            ? 'bg-amber-500 text-slate-950 border-amber-300'
                            : 'bg-slate-800 text-cyan-300 border-slate-700'
                        }`}
                      >
                        {formatOpSymbol(op)}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={cifrasSteps.length === 0}
                      onClick={handleUndoCifras}
                      className="min-h-[44px] px-3 rounded-xl bg-slate-800 text-xs font-bold text-slate-200 disabled:opacity-40 cursor-pointer"
                    >
                      <Undo2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={cifrasSteps.length === 0}
                      onClick={handleResetCifras}
                      className="min-h-[44px] px-3 rounded-xl bg-slate-800 text-xs font-bold text-rose-300 disabled:opacity-40 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {cifrasSteps.length > 0 && (
                  <div className="flex flex-wrap gap-2 font-mono text-xs text-slate-300">
                    {cifrasSteps.map((s) => (
                      <span
                        key={s.id}
                        className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800"
                      >
                        {s.text}
                      </span>
                    ))}
                  </div>
                )}

                {cifrasWarning && (
                  <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/35 rounded-lg px-3 py-2">
                    {cifrasWarning}
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleLockInAnswer()}
                    className="min-h-[48px] px-6 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-sm uppercase cursor-pointer"
                  >
                    Fijar cifra ({bestReachedCifras?.val ?? 0})
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap justify-center gap-2">
                  {letrasTiles.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      disabled={tile.used}
                      onClick={() => handlePickLetrasTile(tile.id)}
                      className={`w-12 h-14 rounded-xl font-mono font-extrabold text-xl flex items-center justify-center cursor-pointer ${
                        tile.used
                          ? 'bg-slate-900 border border-slate-800 text-slate-600'
                          : 'game-tile text-white'
                      }`}
                    >
                      {tile.letter}
                    </button>
                  ))}
                </div>

                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 min-h-[64px] flex flex-wrap items-center justify-center gap-2">
                  {selectedLetterIds.length === 0 ? (
                    <span className="text-xs text-slate-500">
                      Pulsa fichas o escribe con tu teclado
                    </span>
                  ) : (
                    selectedLetterIds.map((id, idx) => (
                      <span
                        key={`${id}_${idx}`}
                        className="w-10 h-11 rounded-lg bg-amber-500/20 border border-amber-400/70 text-amber-200 font-mono font-extrabold text-lg flex items-center justify-center"
                      >
                        {letrasTiles.find((t) => t.id === id)?.letter ?? ''}
                      </span>
                    ))
                  )}
                </div>

                {letrasWarning && (
                  <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/35 rounded-lg px-3 py-2">
                    {letrasWarning}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleShuffleLetras}
                      className="min-h-[42px] px-3 rounded-xl bg-slate-800 text-xs font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>Mezclar</span>
                    </button>
                    <button
                      type="button"
                      disabled={selectedLetterIds.length === 0}
                      onClick={handleRemoveLastLetter}
                      className="min-h-[42px] px-3 rounded-xl bg-slate-800 text-xs font-bold text-cyan-300 disabled:opacity-40 cursor-pointer"
                    >
                      Quitar
                    </button>
                    <button
                      type="button"
                      disabled={selectedLetterIds.length === 0}
                      onClick={handleResetLetras}
                      className="min-h-[42px] px-3 rounded-xl bg-slate-800 text-xs font-bold text-rose-300 disabled:opacity-40 cursor-pointer"
                    >
                      Borrar
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={submitting || currentWord.length < 2}
                    onClick={() => void handleLockInAnswer()}
                    className="min-h-[48px] px-6 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-extrabold text-sm uppercase cursor-pointer"
                  >
                    {submitting
                      ? 'Verificando con Gemini…'
                      : `Enviar palabra (${currentWord.length})`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* ==================== ROUND RESULTS ==================== */}
      {room.status === 'round_results' && (
        <div className="bg-[#0F1B33] border border-amber-500/45 rounded-2xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-mono font-bold uppercase tracking-wider text-amber-300">
                Resultados · Ronda {room.roundIndex + 1} / {room.totalRounds}
              </div>
              <div className="text-sm text-cyan-200 font-mono mt-1">
                Solución óptima: <strong>{room.bestPossible || '-'}</strong>
              </div>
            </div>

            {isHost && (
              <div className="flex flex-wrap gap-2">
                {room.roundIndex + 1 < room.totalRounds ? (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleHostStartRound(room.roundIndex + 1)}
                    className="min-h-[46px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm uppercase flex items-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    <span>
                      Siguiente ronda (
                      {resolvePhaseForMode(
                        room.formatMode,
                        room.roundIndex + 1,
                      ) === 'cifras'
                        ? 'Cifras'
                        : 'Letras'}
                      )
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleHostFinishMatch()}
                    className="min-h-[46px] px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm uppercase flex items-center gap-2 cursor-pointer"
                  >
                    <Trophy className="w-4 h-4" />
                    <span>Ver Podio Final</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2">
            {players.map((p, idx) => (
              <div
                key={p.uid}
                className="rounded-xl bg-slate-950/75 border border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-slate-400 w-5">
                    #{idx + 1}
                  </span>
                  <div>
                    <div className="font-bold text-white flex items-center gap-2">
                      <span>{p.displayName}</span>
                      {room.teamMode && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                            p.team === 'B'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-sky-500/20 text-sky-300'
                          }`}
                        >
                          {p.team === 'B' ? 'Rojo' : 'Azul'}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400">
                      {p.lastRoundAnswer} · {p.lastRoundDetail}
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-sm font-bold text-emerald-400">
                    +{p.lastRoundPoints} pts
                  </div>
                  <div className="text-xs text-amber-300">
                    Total: {p.score}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== FINISHED PODIUM ==================== */}
      {room.status === 'finished' && (
        <div className="bg-[#0F1B33] border border-amber-400/60 rounded-2xl p-6 space-y-6 text-center">
          <div className="flex flex-col items-center gap-2">
            <Sparkles className="w-10 h-10 text-amber-400" />
            <h3 className="text-3xl font-extrabold text-amber-300">
              {room.teamMode
                ? teamTotals.scoreA > teamTotals.scoreB
                  ? '¡Victoria del Equipo Azul!'
                  : teamTotals.scoreB > teamTotals.scoreA
                    ? '¡Victoria del Equipo Rojo!'
                    : '¡Empate entre Equipos!'
                : players[0]
                  ? `¡Campeón: ${players[0].displayName}!`
                  : 'Fin de la partida'}
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-left">
            {players.slice(0, 3).map((p, idx) => (
              <div
                key={p.uid}
                className={`rounded-2xl border p-4 space-y-1.5 ${
                  idx === 0
                    ? 'bg-amber-500/15 border-amber-400'
                    : 'bg-slate-950/75 border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-amber-300">
                    #{idx + 1} PUESTO
                  </span>
                  {idx === 0 && <Award className="w-5 h-5 text-amber-400" />}
                </div>
                <div className="text-lg font-extrabold text-white">
                  {p.displayName}
                </div>
                <div className="text-2xl font-mono font-black text-cyan-300">
                  {p.score} pts
                </div>
                <div className="text-xs text-slate-400">
                  Exactos/Plenos: {p.exactCount ?? 0}
                  {p.bestWord ? ` · Mejor: ${p.bestWord}` : ''}
                </div>
              </div>
            ))}
          </div>

          {(room.roundHistory?.length ?? 0) > 0 && (
            <div className="text-left space-y-2">
              <button
                type="button"
                onClick={() => setShowHistory((s) => !s)}
                className="inline-flex items-center gap-2 text-xs font-bold text-cyan-300 hover:text-cyan-200 cursor-pointer"
              >
                <History className="w-4 h-4" />
                <span>
                  {showHistory
                    ? 'Ocultar historial de rondas'
                    : `Ver historial (${room.roundHistory?.length ?? 0} rondas)`}
                </span>
              </button>

              {showHistory && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                  {(room.roundHistory ?? []).map((h) => (
                    <div
                      key={h.roundIndex}
                      className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between font-mono text-cyan-300">
                        <span>
                          R{h.roundIndex + 1} · {h.phase.toUpperCase()}
                          {h.doubled ? ' (×2)' : ''}
                        </span>
                        <span className="text-amber-300">
                          {h.winnerName} (+{h.winnerPoints})
                        </span>
                      </div>
                      <div className="text-slate-300">{h.challengeLabel}</div>
                      <div className="text-slate-400">Óptimo: {h.bestPossible}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap justify-center gap-3 pt-2">
            {isHost && (
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleHostRematch()}
                className="min-h-[48px] px-6 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm uppercase inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Jugar revancha en esta sala</span>
              </button>
            )}
            {isHost || isHostedRoom ? (
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleCloseRoom()}
                className="min-h-[48px] px-6 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-400/70 text-white font-extrabold text-sm cursor-pointer disabled:opacity-60"
              >
                {busyAction ? 'Cerrando sala…' : 'Cerrar sala'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleLeaveRoom()}
                className="min-h-[48px] px-6 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm cursor-pointer"
              >
                Volver al directorio
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
