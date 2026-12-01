import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Award,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Flame,
  Hash,
  Link2,
  LogOut,
  Play,
  Plus,
  RotateCcw,
  Send,
  Shuffle,
  Sparkles,
  Trophy,
  Undo2,
  Users,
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
  createMultiplayerRoom,
  finalizeRoomRound,
  finishMultiplayerMatch,
  joinMultiplayerRoom,
  leaveMultiplayerRoom,
  type MultiplayerRoom,
  type RoomPlayer,
  type RoomSubmission,
  startNextRoomRound,
  submitPlayerAnswer,
  subscribeToMySubmission,
  subscribeToRoom,
  subscribeToRoomPlayers,
  subscribeToRoomSubmissionsForHost,
} from '../engine/multiplayer';
import { soundEngine } from '../engine/sound';
import type { AppSettings, PlayerStats } from '../engine/storage';
import { AuthPanel } from './AuthModal';

interface MultiplayerArenaProps {
  stats: PlayerStats;
  settings?: AppSettings;
  initialPin?: string;
  onSyncMatchWin?: (won: boolean) => void;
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

export function MultiplayerArena({
  stats: _stats,
  settings,
  initialPin = '',
  onSyncMatchWin,
}: MultiplayerArenaProps) {
  const prefersReducedMotion = useReducedMotion();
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
  const [cifrasSec, setCifrasSec] = useState(() => settings?.cifrasTimeLimit || 40);
  const [letrasSec, setLetrasSec] = useState(() => settings?.letrasTimeLimit || 30);
  const [busyAction, setBusyAction] = useState(false);
  const [hubError, setHubError] = useState<string | null>(null);
  const [copiedPin, setCopiedPin] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Active room state
  const [activePin, setActivePin] = useState<string | null>(null);
  const [room, setRoom] = useState<MultiplayerRoom | null>(null);
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  const [hostSubs, setHostSubs] = useState<RoomSubmission[]>([]);
  const [mySubmission, setMySubmission] = useState<RoomSubmission | null>(null);
  const [timeLeft, setTimeLeft] = useState(0);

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

  // Subscribe to active room & players
  useEffect(() => {
    if (!activePin || !isVerified) return;
    const unsubRoom = subscribeToRoom(activePin, (nextRoom) => {
      setRoom(nextRoom);
      if (!nextRoom) {
        setActivePin(null);
        setHubError('La sala se ha cerrado.');
      }
    });
    const unsubPlayers = subscribeToRoomPlayers(activePin, setPlayers);
    return () => {
      unsubRoom();
      unsubPlayers();
    };
  }, [activePin, isVerified]);

  const isHost = Boolean(
    room &&
      user &&
      (room.hostUid === user.uid ||
        room.hostUid.includes(user.uid) ||
        user.uid.includes(room.hostUid) ||
        players.some((p) => p.uid === user.uid && p.hostUid === room.hostUid) ||
        players.length === 0 ||
        players[0]?.uid === user.uid)
  );
  const activeRoundIndex = room?.roundIndex ?? 0;

  // Subscribe to host submissions & player's own submission
  useEffect(() => {
    if (!activePin || !room || !user || !isVerified) return;
    const unsubMy = subscribeToMySubmission(
      activePin,
      room.roundIndex,
      user.uid,
      setMySubmission,
    );
    let unsubHost: (() => void) | undefined;
    if (room.hostUid === user.uid) {
      unsubHost = subscribeToRoomSubmissionsForHost(
        activePin,
        user.uid,
        room.roundIndex,
        setHostSubs,
      );
    } else {
      setHostSubs([]);
    }
    return () => {
      unsubMy();
      unsubHost?.();
    };
  }, [activePin, room?.hostUid, room?.roundIndex, user, isVerified]);

  // Reset local interactive board ONLY ONCE per round when entering playing phase
  useEffect(() => {
    if (!room) {
      initializedRoundKeyRef.current = '';
      return;
    }
    if (room.status !== 'playing') {
      initializedRoundKeyRef.current = '';
      return;
    }

    const roundKey = `${room.roomPin}_${room.roundIndex}_${room.roundPhase}`;
    if (initializedRoundKeyRef.current === roundKey) {
      // Board already initialized for this round: ignore periodic background polls/SSE updates
      return;
    }
    initializedRoundKeyRef.current = roundKey;
    finalizedRoundRef.current = -1;

    setCifrasWarning(null);
    setLetrasWarning(null);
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
  }, [room?.roomPin, room?.roundIndex, room?.status, room?.roundPhase, room?.numbers, room?.letters]);

  // Sound cues on status changes + podium cloud stat sync
  useEffect(() => {
    if (!room) {
      prevStatusRef.current = null;
      return;
    }
    if (prevStatusRef.current !== room.status) {
      if (room.status === 'playing') {
        soundEngine.play('gong');
      } else if (room.status === 'round_results') {
        soundEngine.play('exact');
      } else if (room.status === 'finished') {
        soundEngine.play('gong');
        if (
          user &&
          syncedFinishRef.current !== room.roomPin &&
          players.length > 0
        ) {
          syncedFinishRef.current = room.roomPin;
          const winner = players[0];
          onSyncMatchWin?.(winner?.uid === user.uid);
        }
      }
      prevStatusRef.current = room.status;
    }
  }, [room, players, user, onSyncMatchWin]);

  // Synchronized countdown clock driven by room.roundEndsAtMs
  useEffect(() => {
    if (!room || room.status !== 'playing') {
      setTimeLeft(0);
      return;
    }
    const updateClock = () => {
      const rem = Math.max(0, Math.ceil((room.roundEndsAtMs - Date.now()) / 1000));
      setTimeLeft(rem);
    };
    updateClock();
    const id = window.setInterval(updateClock, 200);
    return () => window.clearInterval(id);
  }, [room?.status, room?.roundEndsAtMs]);

  // Host auto-finalizes round when everyone answered or timer expires
  useEffect(() => {
    if (!room || !isHost || room.status !== 'playing') return;
    if (finalizedRoundRef.current === room.roundIndex) return;

    const allAnswered =
      players.length > 0 &&
      players.every((p) => hostSubs.some((s) => s.uid === p.uid));

    const speedBonusEnabled = settings?.multiplayerSpeedBonusEnabled ?? true;

    if (allAnswered) {
      finalizedRoundRef.current = room.roundIndex;
      void finalizeRoomRound(room, players, hostSubs, speedBonusEnabled);
      return;
    }

    if (!room.roundEndsAtMs || room.roundEndsAtMs <= 0) return;

    const msLeft = room.roundEndsAtMs - Date.now() + 500;
    const timeoutId = window.setTimeout(() => {
      if (finalizedRoundRef.current !== room.roundIndex) {
        finalizedRoundRef.current = room.roundIndex;
        void finalizeRoomRound(room, players, hostSubs, speedBonusEnabled);
      }
    }, Math.max(1000, msLeft));

    return () => window.clearTimeout(timeoutId);
  }, [
    room?.roomPin,
    room?.roundIndex,
    room?.status,
    room?.roundEndsAtMs,
    isHost,
    players,
    hostSubs,
    settings?.multiplayerSpeedBonusEnabled,
  ]);

  const currentWord = useMemo(() => {
    const map = new Map(letrasTiles.map((t) => [t.id, t.letter]));
    return selectedLetterIds.map((id) => map.get(id) ?? '').join('');
  }, [letrasTiles, selectedLetterIds]);

  const bestReachedCifras = useMemo(() => {
    if (!room || room.roundPhase !== 'cifras' || cifrasTiles.length === 0) {
      return null;
    }
    // Prefer intermediate results first if any exist, otherwise closest original tile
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

  const handleCreateRoom = async () => {
    if (!user || !isVerified) return;
    soundEngine.play('tick');
    setBusyAction(true);
    setHubError(null);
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
        totalRounds,
        cifrasSeconds: cifrasSec,
        letrasSeconds: letrasSec,
        avatarColor,
      });
      soundEngine.play('exact');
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

  const handleJoinRoom = async () => {
    if (!user || !isVerified) return;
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
        roomPin: joinPin,
        uid: user.uid,
        displayName: cleanName,
        avatarColor,
      });
      soundEngine.play('exact');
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

  const handleLeaveRoom = async () => {
    if (!room || !user) {
      setActivePin(null);
      return;
    }
    soundEngine.play('tick');
    const pin = room.roomPin;
    setActivePin(null);
    setRoom(null);
    setPlayers([]);
    setMySubmission(null);
    try {
      await leaveMultiplayerRoom(pin, user.uid);
    } catch {
      // Ignore cleanup error if room already closed
    }
  };

  const handleClickCifrasTile = (tileId: string) => {
    if (mySubmission || !room || room.status !== 'playing') return;
    const tile = cifrasTiles.find((t) => t.id === tileId);
    if (!tile || tile.used) return;
    soundEngine.play('tick');
    setCifrasWarning(null);

    if (!selectedTileA) {
      setSelectedTileA(tileId);
      return;
    }
    if (selectedTileA === tileId) {
      setSelectedTileA(null);
      setSelectedOp(null);
      return;
    }
    if (!selectedOp) {
      setSelectedTileA(tileId);
      return;
    }

    const tileA = cifrasTiles.find((t) => t.id === selectedTileA);
    if (!tileA) return;
    const evalRes = evaluateCifrasOperation(tileA.val, selectedOp, tile.val);
    if (!evalRes.ok) {
      soundEngine.play('error');
      setCifrasWarning(evalRes.reason);
      return;
    }

    const resultTileId = `res_${room.roundIndex}_${cifrasSteps.length + 1}_${Date.now()}`;
    const stepText = `${tileA.val} ${formatOpSymbol(selectedOp)} ${tile.val} = ${evalRes.result}`;
    setCifrasTiles((prev) => [
      ...prev.map((t) =>
        t.id === tileA.id || t.id === tile.id ? { ...t, used: true } : t,
      ),
      { id: resultTileId, val: evalRes.result, isOriginal: false, used: false },
    ]);
    setCifrasSteps((prev) => [
      ...prev,
      {
        id: resultTileId,
        a: tileA.val,
        op: selectedOp,
        b: tile.val,
        result: evalRes.result,
        tileAId: tileA.id,
        tileBId: tile.id,
        resultTileId,
        text: stepText,
      },
    ]);
    setSelectedTileA(null);
    setSelectedOp(null);
    if (evalRes.result === room.target) {
      soundEngine.play('exact');
    }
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
    setCifrasWarning(null);
  };

  const handleResetCifras = () => {
    if (!room || mySubmission) return;
    soundEngine.play('undo');
    setCifrasSteps([]);
    setSelectedTileA(null);
    setSelectedOp(null);
    setCifrasWarning(null);
    setCifrasTiles(
      room.numbers.map((n, i) => ({
        id: `c_${room.roundIndex}_${i}`,
        val: n,
        isOriginal: true,
        used: false,
      })),
    );
  };

  const handleSubmitCifras = async () => {
    if (!room || !user || mySubmission || submitting) return;
    soundEngine.play('tick');
    setSubmitting(true);
    try {
      const val = bestReachedCifras?.val ?? 0;
      const diff = bestReachedCifras?.diff ?? Math.abs(val - room.target);
      const scored = scoreCifrasDifference(diff);
      const elapsedMs = Math.max(0, Date.now() - room.roundStartedAtMs);
      const answerSummary =
        cifrasSteps.length > 0
          ? `${val} (${cifrasSteps.map((s) => s.text).join(' · ')})`
          : String(val);

      await submitPlayerAnswer({
        room,
        uid: user.uid,
        answer: answerSummary.slice(0, 80),
        numericValue: Math.max(0, val),
        points: scored.points,
        detail: scored.label,
        elapsedMs,
      });
      soundEngine.play(scored.points === 10 ? 'exact' : 'win');
    } catch (err) {
      soundEngine.play('error');
      setCifrasWarning(
        err instanceof Error ? err.message : 'No se pudo enviar la respuesta.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleLetterTile = useCallback(
    (tileId: string) => {
      if (mySubmission || !room || room.status !== 'playing') return;
      soundEngine.play('tick');
      setLetrasWarning(null);
      if (selectedLetterIds.includes(tileId)) {
        setSelectedLetterIds((prev) => prev.filter((id) => id !== tileId));
        setLetrasTiles((prev) =>
          prev.map((t) => (t.id === tileId ? { ...t, used: false } : t)),
        );
      } else {
        setSelectedLetterIds((prev) => [...prev, tileId]);
        setLetrasTiles((prev) =>
          prev.map((t) => (t.id === tileId ? { ...t, used: true } : t)),
        );
      }
    },
    [mySubmission, room, selectedLetterIds],
  );

  const handleBackspaceLetter = useCallback(() => {
    if (selectedLetterIds.length === 0 || mySubmission) return;
    soundEngine.play('undo');
    const lastId = selectedLetterIds[selectedLetterIds.length - 1];
    setSelectedLetterIds((prev) => prev.slice(0, -1));
    setLetrasTiles((prev) =>
      prev.map((t) => (t.id === lastId ? { ...t, used: false } : t)),
    );
  }, [selectedLetterIds, mySubmission]);

  const handleClearLetras = () => {
    if (mySubmission) return;
    soundEngine.play('undo');
    setSelectedLetterIds([]);
    setLetrasTiles((prev) => prev.map((t) => ({ ...t, used: false })));
    setLetrasWarning(null);
  };

  const handleShuffleLetras = () => {
    if (mySubmission) return;
    soundEngine.play('tick');
    setLetrasTiles((prev) => {
      const next = [...prev];
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
      return next;
    });
  };

  // Physical keyboard support in Letras multiplayer round
  useEffect(() => {
    if (!room || room.status !== 'playing' || room.roundPhase !== 'letras' || mySubmission) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspaceLetter();
        return;
      }
      const ch = normalizeWord(e.key).replace(/[^A-ZÑ]/g, '');
      if (ch.length === 1) {
        const freeTile = letrasTiles.find((t) => !t.used && t.letter === ch);
        if (freeTile) {
          e.preventDefault();
          handleToggleLetterTile(freeTile.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [room, mySubmission, letrasTiles, handleBackspaceLetter, handleToggleLetterTile]);

  const handleSubmitLetras = async () => {
    if (!room || !user || mySubmission || submitting) return;
    const word = currentWord.trim();
    if (word.length < 2) {
      soundEngine.play('error');
      setLetrasWarning('Forma una palabra de al menos 2 letras antes de enviar.');
      return;
    }

    soundEngine.play('tick');
    setSubmitting(true);
    setLetrasWarning(null);
    try {
      await dictionaryEngine.ensureLoaded();
      const localCheck = dictionaryEngine.validateWord(word);
      let isValid = localCheck.valid;
      let detail = localCheck.detail;

      if (!isValid && navigator.onLine) {
        const apiCheck = await verifyWordViaApi(word, room.letters, {
          includeSuggestions: false,
        });
        if (apiCheck.ok) {
          isValid = apiCheck.valid;
          detail = apiCheck.reason;
        }
      }

      const points = isValid ? word.length : 0;
      const elapsedMs = Math.max(0, Date.now() - room.roundStartedAtMs);
      await submitPlayerAnswer({
        room,
        uid: user.uid,
        answer: word,
        numericValue: word.length,
        points,
        detail: isValid
          ? `${word.length} letras · ${detail}`
          : `No válida · ${detail}`,
        elapsedMs,
      });
      soundEngine.play(isValid ? 'wordHit' : 'error');
    } catch (err) {
      soundEngine.play('error');
      setLetrasWarning(
        err instanceof Error ? err.message : 'No se pudo enviar la palabra.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!room) return;
    const url = `${window.location.origin}/?sala=${room.roomPin}`;
    try {
      await navigator.clipboard.writeText(url);
      soundEngine.play('hint');
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyPin = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.roomPin);
      soundEngine.play('hint');
      setCopiedPin(true);
      window.setTimeout(() => setCopiedPin(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  // Gate 1: Must be signed in & verified with Google or Email
  if (!user || !isVerified) {
    return (
      <div className="max-w-lg mx-auto py-4 sm:py-8">
        <div className="rounded-3xl bg-[#0F1B33] border border-cyan-500/40 shadow-2xl p-6 sm:p-8">
          <AuthPanel
            title="Inicia sesión para jugar en Multijugador"
            subtitle="Entra con Google o con tu correo electrónico para crear salas en directo con PIN o unirte a partidas estilo Kahoot."
          />
        </div>
      </div>
    );
  }

  // Gate 2: Not in a room yet -> Create Room / Join with PIN Hub
  if (!activePin || !room) {
    return (
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="rounded-3xl bg-gradient-to-b from-[#101F3D] to-[#091224] border border-cyan-500/35 p-5 sm:p-7 broadcast-card">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-emerald-300">
                <Zap className="w-3.5 h-3.5" />
                <span>Multijugador en Directo · Estilo Kahoot</span>
              </div>
              <h1 className="font-display font-black text-2xl sm:text-3xl text-white">
                Salas en Vivo de Cifras y Letras
              </h1>
              <p className="text-sm text-slate-300 max-w-2xl">
                Crea un plató con PIN de 6 dígitos e invita a tus amigos desde cualquier dispositivo, o introduce el PIN de una sala activa para competir en tiempo real.
              </p>
            </div>
            <div className="flex items-center gap-2 bg-slate-950/80 border border-slate-800 rounded-2xl px-3.5 py-2">
              <span
                className={`w-3 h-3 rounded-full ${COLOR_BADGES[avatarColor].solid}`}
              />
              <span className="text-xs font-bold text-white">
                {nickname || profile?.displayName || user.email}
              </span>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-white/10 grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
            <div className="space-y-1.5">
              <label
                htmlFor="mp-nickname"
                className="text-xs font-bold text-slate-300 block"
              >
                Tu nombre en la sala
              </label>
              <input
                id="mp-nickname"
                type="text"
                maxLength={32}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Nombre de concursante"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 outline-none text-sm font-semibold text-white select-text"
              />
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-300">
                Color de tu ficha
              </div>
              <div className="flex flex-wrap gap-2">
                {AVATAR_COLOR_LIST.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      soundEngine.play('tick');
                      setAvatarColor(c);
                    }}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                      avatarColor === c
                        ? `${COLOR_BADGES[c].bg} ${COLOR_BADGES[c].border} ${COLOR_BADGES[c].text} ring-2 ring-white/20`
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <span
                      className={`w-3 h-3 rounded-full ${COLOR_BADGES[c].solid}`}
                    />
                    <span className="capitalize">{c}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {hubError && (
          <div className="rounded-2xl bg-rose-500/15 border border-rose-500/45 px-4 py-3 text-sm text-rose-200 font-medium">
            {hubError}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* JOIN WITH PIN (KAHOOT STYLE) */}
          <div className="rounded-3xl bg-[#0B162C] border border-emerald-500/40 p-6 flex flex-col justify-between gap-5 broadcast-card">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs font-mono font-bold">
                <Hash className="w-3.5 h-3.5" />
                <span>CONCURSANTE</span>
              </div>
              <h2 className="font-display font-black text-2xl text-white">
                Unirse con PIN de Sala
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                Introduce el código numérico de 6 dígitos que muestra el anfitrión en su pantalla.
              </p>
            </div>

            <div className="space-y-4">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={joinPin}
                onChange={(e) =>
                  setJoinPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && joinPin.length === 6) {
                    void handleJoinRoom();
                  }
                }}
                placeholder="000000"
                aria-label="PIN de sala de 6 dígitos"
                className="w-full min-h-[68px] text-center font-mono font-black text-3xl sm:text-4xl tracking-[0.25em] rounded-2xl bg-slate-950 border-2 border-emerald-500/40 focus:border-emerald-400 outline-none text-white select-text"
              />
              <button
                type="button"
                disabled={busyAction || joinPin.length !== 6}
                onClick={() => void handleJoinRoom()}
                className="w-full min-h-[52px] px-6 rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950 font-display font-black text-base flex items-center justify-center gap-2 shadow-[0_10px_30px_rgba(16,185,129,0.28)] cursor-pointer disabled:opacity-45"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>{busyAction ? 'Entrando…' : 'Entrar al Plató'}</span>
              </button>
            </div>
          </div>

          {/* CREATE ROOM (HOST) */}
          <div className="rounded-3xl bg-[#0B162C] border border-amber-500/40 p-6 flex flex-col justify-between gap-5 broadcast-card">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-300 text-xs font-mono font-bold">
                <Crown className="w-3.5 h-3.5" />
                <span>ANFITRIÓN</span>
              </div>
              <h2 className="font-display font-black text-2xl text-white">
                Crear Nueva Sala
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                Controla el ritmo de las rondas mientras juegas tú también con tus invitados.
              </p>
            </div>

            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="mp-room-title"
                  className="text-xs font-semibold text-slate-300 block mb-1"
                >
                  Nombre de la sala (opcional)
                </label>
                <input
                  id="mp-room-title"
                  type="text"
                  maxLength={60}
                  value={roomTitle}
                  onChange={(e) => setRoomTitle(e.target.value)}
                  placeholder="Ej. Torneo del Viernes"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 outline-none text-sm text-white select-text"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <span className="text-[11px] font-semibold text-slate-400 block mb-1">
                    Rondas
                  </span>
                  <div className="grid grid-cols-2 gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                    {[4, 6, 8, 10].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setTotalRounds(r)}
                        className={`min-h-[32px] rounded-lg text-xs font-mono font-bold cursor-pointer ${
                          totalRounds === r
                            ? 'bg-amber-400 text-slate-950'
                            : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-[11px] font-semibold text-slate-400 block mb-1">
                    Cifras (s)
                  </span>
                  <div className="grid grid-cols-2 gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                    {[30, 40, 45, 60].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setCifrasSec(s)}
                        className={`min-h-[32px] rounded-lg text-xs font-mono font-bold cursor-pointer ${
                          cifrasSec === s
                            ? 'bg-cyan-400 text-slate-950'
                            : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-[11px] font-semibold text-slate-400 block mb-1">
                    Letras (s)
                  </span>
                  <div className="grid grid-cols-2 gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                    {[25, 30, 40, 50].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setLetrasSec(s)}
                        className={`min-h-[32px] rounded-lg text-xs font-mono font-bold cursor-pointer ${
                          letrasSec === s
                            ? 'bg-amber-400 text-slate-950'
                            : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleCreateRoom()}
                className="w-full min-h-[52px] px-6 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 font-display font-black text-base flex items-center justify-center gap-2 shadow-[0_10px_30px_rgba(251,191,36,0.25)] cursor-pointer disabled:opacity-45"
              >
                <Plus className="w-5 h-5" />
                <span>{busyAction ? 'Creando sala…' : 'Crear Sala y Generar PIN'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // INSIDE ROOM: 1) LOBBY
  // =========================================================================
  if (room.status === 'lobby') {
    return (
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="rounded-3xl bg-gradient-to-b from-[#112244] to-[#081122] border border-cyan-500/45 p-6 sm:p-8 text-center space-y-5 broadcast-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950/80 border border-slate-800 text-xs font-bold text-cyan-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{room.title}</span>
            </span>
            <button
              type="button"
              onClick={() => void handleLeaveRoom()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/40 text-xs font-bold text-slate-300 hover:text-rose-200 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Salir</span>
            </button>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-mono font-bold uppercase tracking-[0.2em] text-amber-300">
              PIN DE LA SALA
            </div>
            <div className="inline-flex items-center justify-center px-8 py-4 rounded-3xl bg-slate-950 border-2 border-cyan-400/60 shadow-[0_0_40px_rgba(34,211,238,0.2)]">
              <span className="font-mono font-black text-4xl sm:text-6xl tracking-[0.18em] text-white">
                {room.roomPin.slice(0, 3)} {room.roomPin.slice(3)}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => void handleCopyPin()}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
              >
                {copiedPin ? (
                  <Check className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Copy className="w-4 h-4 text-cyan-400" />
                )}
                <span>{copiedPin ? 'PIN copiado' : 'Copiar PIN'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyInviteLink()}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-xs font-bold text-cyan-200 cursor-pointer"
              >
                {copiedLink ? (
                  <Check className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Link2 className="w-4 h-4 text-cyan-300" />
                )}
                <span>
                  {copiedLink ? 'Enlace copiado' : 'Copiar enlace de invitación'}
                </span>
              </button>
            </div>
          </div>

          <div className="text-xs font-mono text-slate-400 flex flex-wrap items-center justify-center gap-3">
            <span>{room.totalRounds} rondas alternas</span>
            <span>·</span>
            <span>Cifras {room.cifrasSeconds}s</span>
            <span>·</span>
            <span>Letras {room.letrasSeconds}s</span>
          </div>
        </div>

        <div className="rounded-3xl bg-[#0B162C] border border-slate-800 p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-cyan-400" />
              <h2 className="font-display font-black text-lg text-white">
                Concursantes conectados ({players.length})
              </h2>
            </div>
            {isHost && (
              <button
                type="button"
                onClick={() => void startNextRoomRound(room, 0)}
                className="min-h-[46px] px-6 rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950 font-display font-black text-sm flex items-center gap-2 shadow-lg cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>¡Empezar Partida!</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {players.map((p) => {
              const badge = COLOR_BADGES[p.avatarColor] ?? COLOR_BADGES.cyan;
              return (
                <motion.div
                  key={p.uid}
                  initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className={`rounded-2xl border ${badge.bg} ${badge.border} px-3.5 py-3 flex items-center gap-2.5`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl ${badge.solid} text-slate-950 font-display font-black text-base flex items-center justify-center shrink-0`}
                  >
                    {p.displayName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">
                      {p.displayName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-300 flex items-center gap-1">
                      {p.uid === room.hostUid ? (
                        <>
                          <Crown className="w-3 h-3 text-amber-300" />
                          <span className="text-amber-300">Anfitrión</span>
                        </>
                      ) : (
                        <span>Listo</span>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>

          {!isHost && (
            <div className="text-center text-sm text-slate-300 pt-2">
              Esperando a que <strong className="text-white">{room.hostName}</strong> pulse «¡Empezar Partida!»…
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // INSIDE ROOM: 2) PLAYING ROUND
  // =========================================================================
  if (room.status === 'playing') {
    const roundTotalSec =
      room.roundPhase === 'cifras' ? room.cifrasSeconds : room.letrasSeconds;
    const myPlayer = players.find((p) => p.uid === user.uid);

    return (
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Top Live Room HUD */}
        <div className="rounded-2xl bg-[#0B162C] border border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-xs font-black px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-cyan-300">
              PIN {room.roomPin}
            </span>
            <span className="font-display font-black text-sm sm:text-base text-white">
              Ronda {activeRoundIndex + 1} / {room.totalRounds}
            </span>
            <span
              className={`text-xs font-mono font-bold uppercase px-2.5 py-1 rounded-lg ${
                room.roundPhase === 'cifras'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                  : 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
              }`}
            >
              {room.roundPhase === 'cifras' ? 'Cifras' : 'Letras'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {isHost && (
              <span className="text-xs font-mono font-bold px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300">
                {hostSubs.length} / {players.length} han respondido
              </span>
            )}
            <div className="text-xs font-mono text-slate-300">
              Tus puntos:{' '}
              <strong className="text-amber-300 text-sm">
                {myPlayer?.score ?? 0}
              </strong>
            </div>
            {isHost && (
              <button
                type="button"
                onClick={() => {
                  finalizedRoundRef.current = room.roundIndex;
                  void finalizeRoomRound(
                    room,
                    players,
                    hostSubs,
                    settings?.multiplayerSpeedBonusEnabled ?? true,
                  );
                }}
                className="min-h-[36px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs cursor-pointer"
              >
                Cerrar ronda
              </button>
            )}
          </div>
        </div>

        {/* Synchronized Multiplayer Countdown Bar */}
        <div className="rounded-2xl bg-[#0B162C] border border-slate-800 px-4 py-3 space-y-2">
          <div className="flex items-center justify-between gap-3 text-xs font-semibold">
            <span className="text-slate-300">
              {room.roundPhase === 'cifras'
                ? 'Calcula antes que los demás (+bonus rapidez)'
                : 'Forma la palabra más larga (+bonus rapidez)'}
            </span>
            <span
              className={`font-mono font-black text-base tabular-nums ${
                timeLeft <= 10 ? 'text-rose-400 animate-pulse' : 'text-cyan-300'
              }`}
            >
              {timeLeft}s
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-950 overflow-hidden border border-slate-800">
            <div
              className={`h-full transition-all duration-200 ${
                timeLeft <= 10
                  ? 'bg-gradient-to-r from-rose-500 to-amber-400'
                  : 'bg-gradient-to-r from-cyan-400 to-emerald-400'
              }`}
              style={{
                width: `${Math.max(
                  0,
                  Math.min(100, (timeLeft / Math.max(1, roundTotalSec)) * 100),
                )}%`,
              }}
            />
          </div>
        </div>

        {/* Submitted Waiting Card */}
        {mySubmission ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="rounded-3xl bg-[#0F1B33] border border-emerald-500/45 p-7 text-center space-y-3 broadcast-card"
          >
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h2 className="font-display font-black text-2xl text-white">
              ¡Respuesta enviada!
            </h2>
            <p className="text-sm text-slate-300">
              Has bloqueado:{' '}
              <strong className="text-cyan-300 font-mono">
                {mySubmission.answer}
              </strong>
            </p>
            <p className="text-xs text-slate-400">
              {mySubmission.detail} · Esperando al resto de concursantes o al fin del reloj…
            </p>
          </motion.div>
        ) : room.roundPhase === 'cifras' ? (
          /* CIFRAS INTERACTIVE MULTIPLAYER BOARD */
          <div className="rounded-3xl bg-[#0B162C] border border-cyan-500/35 p-5 sm:p-7 space-y-6 broadcast-card">
            <div className="text-center space-y-1">
              <div className="text-xs font-mono uppercase tracking-[0.2em] text-cyan-300">
                Número Objetivo
              </div>
              <div className="inline-flex items-center justify-center px-8 py-3 rounded-2xl bg-slate-950 border-2 border-cyan-400/60 font-mono font-black text-4xl sm:text-5xl text-white shadow-[0_0_28px_rgba(34,211,238,0.2)]">
                {room.target}
              </div>
              {bestReachedCifras && (
                <div className="text-xs font-mono text-slate-300 pt-1">
                  Mejor marca actual:{' '}
                  <strong
                    className={
                      bestReachedCifras.diff === 0
                        ? 'text-emerald-300'
                        : 'text-amber-300'
                    }
                  >
                    {bestReachedCifras.val}
                  </strong>{' '}
                  ({bestReachedCifras.diff === 0 ? '¡Exacto!' : `a ${bestReachedCifras.diff}`})
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
              {cifrasTiles.map((tile) => {
                const isSelected = selectedTileA === tile.id;
                return (
                  <button
                    key={tile.id}
                    type="button"
                    disabled={tile.used}
                    onClick={() => handleClickCifrasTile(tile.id)}
                    className={`min-w-[64px] sm:min-w-[76px] h-16 px-4 rounded-2xl font-mono font-black text-2xl transition-all cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'game-tile-selected text-white scale-105'
                        : tile.isOriginal
                          ? 'game-tile text-white'
                          : 'game-tile-result text-cyan-100'
                    }`}
                  >
                    {tile.val}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {(['+', '-', '*', '/'] as CifrasOperator[]).map((op) => (
                <button
                  key={op}
                  type="button"
                  disabled={!selectedTileA}
                  onClick={() => {
                    soundEngine.play('tick');
                    setSelectedOp(op);
                  }}
                  className={`w-14 h-14 rounded-2xl font-mono font-black text-2xl border transition-all cursor-pointer disabled:opacity-35 ${
                    selectedOp === op
                      ? 'bg-amber-400 border-amber-200 text-slate-950 scale-105'
                      : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-cyan-300'
                  }`}
                >
                  {formatOpSymbol(op)}
                </button>
              ))}
            </div>

            {cifrasSteps.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                {cifrasSteps.map((s) => (
                  <span
                    key={s.id}
                    className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs font-bold text-cyan-200"
                  >
                    {s.text}
                  </span>
                ))}
              </div>
            )}

            {cifrasWarning && (
              <div className="text-center text-xs font-semibold text-rose-300">
                {cifrasWarning}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                disabled={cifrasSteps.length === 0}
                onClick={handleUndoCifras}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Undo2 className="w-4 h-4" />
                <span>Deshacer</span>
              </button>
              <button
                type="button"
                disabled={cifrasSteps.length === 0}
                onClick={handleResetCifras}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reiniciar</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitCifras()}
                className="min-h-[48px] px-7 rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950 font-display font-black text-sm inline-flex items-center gap-2 shadow-lg cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Enviando…'
                    : `Enviar (${bestReachedCifras?.val ?? 0})`}
                </span>
              </button>
            </div>
          </div>
        ) : (
          /* LETRAS INTERACTIVE MULTIPLAYER BOARD */
          <div className="rounded-3xl bg-[#0B162C] border border-amber-500/35 p-5 sm:p-7 space-y-6 broadcast-card">
            <div className="text-center space-y-2">
              <div className="text-xs font-mono uppercase tracking-[0.2em] text-amber-300">
                Tu Palabra ({currentWord.length} letras)
              </div>
              <div className="min-h-[68px] px-5 py-3 rounded-2xl bg-slate-950 border-2 border-amber-400/50 flex items-center justify-center gap-1.5 flex-wrap">
                {currentWord.length === 0 ? (
                  <span className="text-sm text-slate-500 font-medium">
                    Pulsa las fichas o escribe con tu teclado…
                  </span>
                ) : (
                  currentWord.split('').map((ch, idx) => (
                    <span
                      key={`${ch}_${idx}`}
                      className="w-10 h-11 rounded-xl game-tile-selected font-display font-black text-xl text-white flex items-center justify-center"
                    >
                      {ch}
                    </span>
                  ))
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {letrasTiles.map((tile) => (
                <button
                  key={tile.id}
                  type="button"
                  disabled={tile.used}
                  onClick={() => handleToggleLetterTile(tile.id)}
                  className="w-12 h-14 sm:w-14 sm:h-16 rounded-2xl game-tile font-display font-black text-2xl text-white flex items-center justify-center cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed"
                >
                  {tile.letter}
                </button>
              ))}
            </div>

            {letrasWarning && (
              <div className="text-center text-xs font-semibold text-rose-300">
                {letrasWarning}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                disabled={selectedLetterIds.length === 0}
                onClick={handleBackspaceLetter}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Undo2 className="w-4 h-4" />
                <span>Borrar</span>
              </button>
              <button
                type="button"
                onClick={handleShuffleLetras}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Shuffle className="w-4 h-4" />
                <span>Mezclar</span>
              </button>
              <button
                type="button"
                disabled={selectedLetterIds.length === 0}
                onClick={handleClearLetras}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Limpiar</span>
              </button>
              <button
                type="button"
                disabled={submitting || currentWord.length < 2}
                onClick={() => void handleSubmitLetras()}
                className="min-h-[48px] px-7 rounded-2xl bg-gradient-to-r from-amber-400 to-cyan-400 hover:from-amber-300 hover:to-cyan-300 text-slate-950 font-display font-black text-sm inline-flex items-center gap-2 shadow-lg cursor-pointer disabled:opacity-45"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'Verificando…' : 'Enviar Palabra'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // INSIDE ROOM: 3) ROUND RESULTS LEADERBOARD (KAHOOT STYLE)
  // =========================================================================
  if (room.status === 'round_results') {
    const isLastRound = room.roundIndex + 1 >= room.totalRounds;
    return (
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="rounded-3xl bg-gradient-to-b from-[#112244] to-[#081122] border border-cyan-500/45 p-6 text-center space-y-3 broadcast-card">
          <div className="text-xs font-mono font-bold uppercase tracking-widest text-cyan-300">
            Fin de la Ronda {room.roundIndex + 1} / {room.totalRounds}
          </div>
          <h2 className="font-display font-black text-2xl sm:text-3xl text-white">
            Clasificación en Directo
          </h2>
          {room.bestPossible && (
            <div className="inline-flex flex-wrap items-center justify-center gap-2 px-4 py-2 rounded-2xl bg-slate-950/90 border border-amber-400/40 text-xs sm:text-sm">
              <span className="text-amber-300 font-bold">
                Solución óptima:
              </span>
              <span className="font-mono font-bold text-white">
                {room.bestPossible}
              </span>
            </div>
          )}
        </div>

        <div className="rounded-3xl bg-[#0B162C] border border-slate-800 p-5 space-y-2.5">
          {players.map((p, idx) => {
            const badge = COLOR_BADGES[p.avatarColor] ?? COLOR_BADGES.cyan;
            const isMe = p.uid === user.uid;
            return (
              <motion.div
                key={p.uid}
                layout
                className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 ${
                  isMe
                    ? 'bg-cyan-500/15 border-cyan-400/60'
                    : 'bg-slate-950/75 border-slate-800'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-slate-900 border border-slate-700 font-mono font-black text-sm text-white flex items-center justify-center shrink-0">
                    #{idx + 1}
                  </div>
                  <div
                    className={`w-9 h-9 rounded-xl ${badge.solid} text-slate-950 font-display font-black text-base flex items-center justify-center shrink-0`}
                  >
                    {p.displayName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-white truncate">
                        {p.displayName}
                      </span>
                      {p.streak >= 2 && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-bold text-amber-300">
                          <Flame className="w-3.5 h-3.5" />
                          {p.streak}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 truncate">
                      {p.lastRoundAnswer} · {p.lastRoundDetail}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="font-mono font-black text-lg text-white tabular-nums">
                    {p.score} pts
                  </div>
                  <div
                    className={`text-xs font-mono font-bold tabular-nums ${
                      p.lastRoundPoints > 0
                        ? 'text-emerald-300'
                        : 'text-slate-500'
                    }`}
                  >
                    +{p.lastRoundPoints} esta ronda
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => void handleLeaveRoom()}
            className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 cursor-pointer"
          >
            Salir de la sala
          </button>

          {isHost ? (
            <button
              type="button"
              onClick={() => {
                if (isLastRound) {
                  void finishMultiplayerMatch(room.roomPin);
                } else {
                  void startNextRoomRound(room, room.roundIndex + 1);
                }
              }}
              className="min-h-[50px] px-7 rounded-2xl bg-gradient-to-r from-cyan-400 to-amber-400 hover:from-cyan-300 hover:to-amber-300 text-slate-950 font-display font-black text-base inline-flex items-center gap-2 shadow-lg cursor-pointer"
            >
              {isLastRound ? (
                <>
                  <Trophy className="w-5 h-5" />
                  <span>Ver Podio Final</span>
                </>
              ) : (
                <>
                  <Play className="w-5 h-5 fill-current" />
                  <span>Siguiente Ronda ({room.roundIndex + 2})</span>
                </>
              )}
            </button>
          ) : (
            <div className="text-xs text-slate-300 font-medium">
              Esperando a que el anfitrión lance la siguiente ronda…
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // INSIDE ROOM: 4) FINAL PODIUM (KAHOOT STYLE)
  // =========================================================================
  const first = players[0];
  const second = players[1];
  const third = players[2];

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="rounded-3xl bg-gradient-to-b from-[#16254A] to-[#081020] border border-amber-400/50 p-6 sm:p-8 text-center space-y-6 broadcast-card">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-amber-400/15 border border-amber-400/45 text-amber-300 text-xs font-mono font-bold uppercase">
          <Trophy className="w-4 h-4" />
          <span>Podio Final · {room.title}</span>
        </div>

        {/* 3-Step Kahoot Podium */}
        <div className="grid grid-cols-3 items-end gap-3 sm:gap-5 max-w-2xl mx-auto pt-4">
          {/* 2nd Place */}
          <div className="flex flex-col items-center gap-2">
            {second ? (
              <>
                <div className="text-sm font-bold text-slate-200 truncate max-w-full">
                  {second.displayName}
                </div>
                <div className="text-xs font-mono text-cyan-300">
                  {second.score} pts
                </div>
                <div className="w-full h-24 sm:h-28 rounded-t-2xl bg-gradient-to-b from-slate-400/35 to-slate-700/40 border border-slate-300/40 flex flex-col items-center justify-center">
                  <span className="font-display font-black text-3xl text-slate-100">
                    2º
                  </span>
                </div>
              </>
            ) : (
              <div className="w-full h-20 rounded-t-2xl bg-slate-900/40 border border-slate-800/60" />
            )}
          </div>

          {/* 1st Place */}
          <div className="flex flex-col items-center gap-2">
            {first && (
              <>
                <Crown className="w-8 h-8 text-amber-300" />
                <div className="text-base sm:text-lg font-display font-black text-white truncate max-w-full">
                  {first.displayName}
                </div>
                <div className="text-sm font-mono font-bold text-amber-300">
                  {first.score} pts
                </div>
                <div className="w-full h-32 sm:h-40 rounded-t-2xl bg-gradient-to-b from-amber-400/45 to-amber-700/30 border-2 border-amber-300/70 flex flex-col items-center justify-center shadow-[0_0_32px_rgba(251,191,36,0.25)]">
                  <Award className="w-7 h-7 text-amber-200 mb-1" />
                  <span className="font-display font-black text-4xl text-white">
                    1º
                  </span>
                </div>
              </>
            )}
          </div>

          {/* 3rd Place */}
          <div className="flex flex-col items-center gap-2">
            {third ? (
              <>
                <div className="text-sm font-bold text-slate-200 truncate max-w-full">
                  {third.displayName}
                </div>
                <div className="text-xs font-mono text-amber-200">
                  {third.score} pts
                </div>
                <div className="w-full h-18 sm:h-20 rounded-t-2xl bg-gradient-to-b from-amber-700/40 to-amber-950/50 border border-amber-600/45 flex flex-col items-center justify-center">
                  <span className="font-display font-black text-2xl text-amber-200">
                    3º
                  </span>
                </div>
              </>
            ) : (
              <div className="w-full h-16 rounded-t-2xl bg-slate-900/40 border border-slate-800/60" />
            )}
          </div>
        </div>
      </div>

      <div className="rounded-3xl bg-[#0B162C] border border-slate-800 p-5 space-y-2">
        {players.map((p, idx) => (
          <div
            key={p.uid}
            className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-slate-950/75 border border-slate-800"
          >
            <span className="text-sm font-bold text-white">
              {idx + 1}. {p.displayName}
            </span>
            <span className="font-mono font-black text-cyan-300">
              {p.score} pts
            </span>
          </div>
        ))}
      </div>

      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => {
            setActivePin(null);
            setRoom(null);
            setPlayers([]);
            setMySubmission(null);
          }}
          className="min-h-[48px] px-8 rounded-2xl bg-gradient-to-r from-cyan-400 to-amber-400 text-slate-950 font-display font-black text-sm cursor-pointer"
        >
          Volver a Salas Multijugador
        </button>
      </div>
    </div>
  );
}
