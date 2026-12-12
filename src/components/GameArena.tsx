import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  BookmarkPlus,
  Bot,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Dices,
  Flame,
  Heart,
  KeyRound,
  Lightbulb,
  Link2,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Snowflake,
  Sparkles,
  TimerOff,
  Trophy,
  Undo2,
  Unlock,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  type CifrasOperator,
  type CifrasSolution,
  evaluateCifrasOperation,
  formatOpSymbol,
  generateCifrasRound,
  pickCpuCifrasPlay,
  scoreCifrasDifference,
  solveCifras,
} from '../engine/cifras';
import {
  dictionaryEngine,
  type DictionaryStats,
  normalizeWord,
  type RackWordMatch,
} from '../engine/dictionary';
import {
  type CpuLetrasPlay,
  fetchLlaveWordViaApi,
  type LlaveWordChallenge,
  solveRackViaApi,
  verifyWordViaApi,
} from '../engine/letrasApi';
import { GAME_MODES_CATALOG } from '../engine/modes';
import { soundEngine } from '../engine/sound';
import {
  type AppSettings,
  type GameMode,
  type GamePhase,
  type PlayerStats,
  type RoundHistoryEntry,
  type SavedPuzzle,
} from '../engine/storage';
import {
  CountdownClimaxOverlay,
  getCountdownClimaxStageClass,
} from './CountdownClimaxOverlay';
import { StudioTimer } from './StudioTimer';

interface GameArenaProps {
  initialMode?: GameMode;
  onSwitchMode?: (mode: GameMode) => void;
  settings: AppSettings;
  dictStats: DictionaryStats;
  stats?: PlayerStats;
  pendingPuzzle?: SavedPuzzle | null;
  onClearPendingPuzzle?: () => void;
  onSavePuzzle?: (puzzle: SavedPuzzle) => void;
  onRecordSurvivalBest?: (roundsCleared: number) => void;
  onRecordBombaBest?: (score: number) => void;
  onRecordDueloFinalWin?: (won: boolean) => void;
  onRecordRound: (entry: RoundHistoryEntry) => void;
  onRecordMatchEnd: (outcome: 'win' | 'loss' | 'draw' | 'solo') => void;
  onStageStateChange?: (state: { mode: GameMode; phase: GamePhase }) => void;
}

interface CifrasTile {
  id: string;
  val: number;
  isOriginal: boolean;
  used: boolean;
}

interface CifrasStepRecord {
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

interface LetrasTile {
  id: string;
  letter: string;
  used: boolean;
}

interface PendingDuelResult {
  answer: string;
  points: number;
  detail: string;
  isPerfect: boolean;
}

interface RoundOutcome {
  phase: GamePhase;
  userAnswer: string;
  userPoints: number;
  userDetail: string;
  isPerfect: boolean;
  p2Answer?: string;
  p2Points?: number;
  p2Detail?: string;
  cpuAnswer?: string;
  cpuPoints?: number;
  cpuDetail?: string;
  cifrasSolution?: CifrasSolution;
  letrasMatches?: RackWordMatch[];
  selectedMatch?: RackWordMatch | null;
}

const MODE_OPTIONS: { id: GameMode; label: string }[] = [
  { id: 'partida', label: 'Partida TV' },
  { id: 'duelo_cpu', label: 'Vs Máquina' },
  { id: 'duelo_local', label: '2 Jugadores' },
  { id: 'ronda_final', label: 'Ronda Final' },
  { id: 'la_llave', label: 'La Llave' },
  { id: 'duelo_final', label: 'Duelo Final' },
  { id: 'supervivencia', label: 'Supervivencia' },
  { id: 'blitz', label: 'Blitz 30s' },
  { id: 'gran_experto', label: 'Modo Experto' },
  { id: 'maraton', label: 'Maratón 10' },
  { id: 'cifras', label: 'Sólo Cifras' },
  { id: 'letras', label: 'Sólo Letras' },
  { id: 'ultra_hard', label: 'Letras Ultra Hard' },
  { id: 'ruleta_caos', label: 'Ruleta del Plató' },
  { id: 'bomba_tiempo', label: 'Cuenta Atrás Letal' },
  { id: 'cifras_extremas', label: 'Cifras Extremas' },
];

type ChaosModifierId =
  | 'double_pts'
  | 'turbo_20s'
  | 'giant_target'
  | 'seven_vowels'
  | 'ultra_tilde'
  | 'pleno_bonus'
  | 'no_hints';

interface ChaosModifier {
  id: ChaosModifierId;
  label: string;
  badge: string;
  desc: string;
  phaseScope: 'both' | GamePhase;
}

const CHAOS_MODIFIERS: ChaosModifier[] = [
  {
    id: 'double_pts',
    label: 'Foco Dorado ×2',
    badge: '×2 PUNTOS',
    desc: 'Toda puntuación positiva obtenida en esta ronda se multiplica por 2.',
    phaseScope: 'both',
  },
  {
    id: 'turbo_20s',
    label: 'Reloj Turbo 20s',
    badge: '20s +4 BONUS',
    desc: 'Solo 20 segundos en el reloj, pero sumarás +4 puntos extra si puntúas.',
    phaseScope: 'both',
  },
  {
    id: 'giant_target',
    label: 'Objetivo Gigante',
    badge: '500–1999 +5',
    desc: 'Objetivo entre 500 y 1.999; +5 puntos extra al puntuar en Cifras.',
    phaseScope: 'cifras',
  },
  {
    id: 'seven_vowels',
    label: 'Lluvia de Vocales',
    badge: '7 VOCALES',
    desc: 'Atril especial con 7 vocales y 3 consonantes listo al instante.',
    phaseScope: 'letras',
  },
  {
    id: 'ultra_tilde',
    label: 'Tilde Obligatoria',
    badge: 'ULTRA HARD +3',
    desc: 'Activa ortografía estricta de tildes en esta ronda (+3 pts extra al acertar).',
    phaseScope: 'letras',
  },
  {
    id: 'pleno_bonus',
    label: 'Caza del Pleno',
    badge: '+8 POR PLENO',
    desc: 'Exacto en Cifras o palabra de 7+ letras otorga +8 puntos adicionales.',
    phaseScope: 'both',
  },
  {
    id: 'no_hints',
    label: 'Sin Pistas (+5)',
    badge: 'PURO +5',
    desc: 'Sin pistas disponibles en esta ronda, pero +5 pts extra al puntuar.',
    phaseScope: 'both',
  },
];

const ACCENTED_VOWELS: Record<string, string> = {
  A: 'Á',
  E: 'É',
  I: 'Í',
  O: 'Ó',
  U: 'Ú',
};

export const TIME_PRESETS: { v: number; label: string }[] = [
  { v: 30, label: '30s' },
  { v: 40, label: '40s' },
  { v: 45, label: '45s' },
  { v: 60, label: '60s' },
  { v: 90, label: '90s' },
  { v: 0, label: '∞' },
];

function resolvePhaseTimeLimit(
  settings: AppSettings,
  phase: GamePhase,
  mode: GameMode,
  chaosMod?: ChaosModifier | null,
  bombaPool?: number,
): number {
  if (mode === 'ruleta_caos' && chaosMod?.id === 'turbo_20s') return 20;
  if (mode === 'bomba_tiempo') return Math.max(1, bombaPool ?? 35);
  if (mode === 'blitz') return 30;
  if (mode === 'duelo_final') return 35;
  if (mode === 'ronda_final') return 45;
  return phase === 'cifras'
    ? settings.cifrasTimeLimit
    : settings.letrasTimeLimit;
}

const FALLBACK_LLAVE_WORDS: LlaveWordChallenge[] = [
  {
    word: 'BRUJULA',
    length: 7,
    definition: 'Instrumento con aguja imantada que señala siempre el norte.',
  },
  {
    word: 'LAMPARA',
    length: 7,
    definition: 'Utensilio o aparato que sirve para dar luz en un espacio.',
  },
  {
    word: 'ANCLAJE',
    length: 7,
    definition: 'Acción o punto de sujeción firme de una estructura o barco.',
  },
  {
    word: 'TECLADO',
    length: 7,
    definition: 'Conjunto de teclas para escribir o tocar música.',
  },
  {
    word: 'MIRADOR',
    length: 7,
    definition: 'Lugar alto o balcón pensado para contemplar un paisaje.',
  },
  {
    word: 'VENTANA',
    length: 7,
    definition: 'Abertura en una pared que deja pasar la luz y el aire.',
  },
];

const VERIFICATION_PHRASES = [
  'Consultando al tribunal lingüístico del plató…',
  'El jurado revisa cada letra bajo los focos…',
  'Pasando tu palabra por el filtro oficial de la RAE…',
  'Momento de máxima tensión en la mesa de letras…',
  'Comprobando raíces, conjugaciones y acepciones…',
  '¿Aplauso del estudio o veredicto implacable?',
  'Contrastando letra a letra con el diccionario español…',
  'Esperando la luz verde de la dirección del programa…',
];

const CIFRAS_VERIFICATION_PHRASES = [
  'Comprobando operaciones y resultado en el marcador…',
  'Contrastando tu cifra con el objetivo oficial…',
  'El jurado revisa cada paso aritmético bajo los focos…',
  'Momento de máxima tensión en la mesa de cifras…',
  'Calculando la distancia exacta respecto al objetivo…',
  '¿Pleno exacto de 10 puntos o aproximación válida?',
];

type RoundVerifyState =
  | {
      kind: 'letras';
      status: 'countdown';
      word: string;
      rack: string[];
      countdown: number;
      phrase: string;
      waitingApi: boolean;
      emptyReason?: 'timeout' | 'manual';
    }
  | {
      kind: 'letras';
      status: 'verdict';
      word: string;
      rack: string[];
      valid: boolean;
      reason: string;
      apiError?: string;
      apiExtras?: { bestWords?: RackWordMatch[]; cpuPlay?: CpuLetrasPlay };
      emptyReason?: 'timeout' | 'manual';
    }
  | {
      kind: 'cifras';
      status: 'countdown';
      submittedValue: number;
      targetNumber: number;
      countdown: number;
      phrase: string;
      waitingApi: false;
    }
  | {
      kind: 'cifras';
      status: 'verdict';
      submittedValue: number;
      targetNumber: number;
      diff: number;
      points: number;
      label: string;
      valid: boolean;
      exact: boolean;
      reason: string;
      stepsCount: number;
    };

export function encodePuzzleCode(
  phase: GamePhase,
  target: number | null,
  numbers: number[],
  letters: string[],
): string {
  if (phase === 'cifras' && target !== null && numbers.length >= 2) {
    return `CL-C:${target}:${numbers.join(',')}`;
  }
  return `CL-L:${letters.join('')}`;
}

export function parsePuzzleCode(raw: string):
  | { ok: true; phase: 'cifras'; target: number; numbers: number[] }
  | { ok: true; phase: 'letras'; letters: string[] }
  | { ok: false; error: string } {
  const cleaned = raw.trim().toUpperCase();
  if (cleaned.startsWith('CL-C:')) {
    const parts = cleaned.slice(5).split(':');
    if (parts.length !== 2) {
      return { ok: false, error: 'Formato esperado: CL-C:OBJETIVO:N1,N2,...' };
    }
    const target = Number(parts[0]);
    const nums = parts[1]
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
    if (!Number.isInteger(target) || target < 1 || target > 99999) {
      return { ok: false, error: 'El objetivo del código no es válido.' };
    }
    if (nums.length < 2 || nums.length > 6) {
      return { ok: false, error: 'El código debe contener entre 2 y 6 cifras.' };
    }
    return { ok: true, phase: 'cifras', target, numbers: nums };
  }
  if (cleaned.startsWith('CL-L:')) {
    const letters = normalizeWord(cleaned.slice(5))
      .replace(/[^A-ZÑ]/g, '')
      .split('');
    if (letters.length < 4 || letters.length > 10) {
      return {
        ok: false,
        error: 'El código de Letras debe tener entre 4 y 10 letras.',
      };
    }
    return { ok: true, phase: 'letras', letters };
  }
  return {
    ok: false,
    error: 'Usa un código válido (ej: CL-C:847:25,50,75,4,8,3 o CL-L:ESTACIONAR).',
  };
}

export function GameArena({
  initialMode = 'partida',
  onSwitchMode,
  settings,
  dictStats: _dictStats,
  pendingPuzzle,
  onClearPendingPuzzle,
  onSavePuzzle,
  onRecordSurvivalBest,
  onRecordBombaBest,
  onRecordDueloFinalWin,
  onRecordRound,
  onRecordMatchEnd,
  onStageStateChange,
}: GameArenaProps) {
  const prefersReducedMotion = useReducedMotion();
  const [mode, setMode] = useState<GameMode>(initialMode);
  const [phase, setPhase] = useState<GamePhase>(
    initialMode === 'letras' ||
      initialMode === 'la_llave' ||
      initialMode === 'ultra_hard'
      ? 'letras'
      : 'cifras',
  );
  const [roundNum, setRoundNum] = useState(1);
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [blitzStreak, setBlitzStreak] = useState(0);
  const [survivalLives, setSurvivalLives] = useState(3);
  const [survivalRoundsCleared, setSurvivalRoundsCleared] = useState(0);
  const [bombaTimePool, setBombaTimePool] = useState(35);
  const [lastBombaDelta, setLastBombaDelta] = useState<string | null>(null);
  const [chaosModifier, setChaosModifier] = useState<ChaosModifier | null>(null);
  const [rouletteSpinning, setRouletteSpinning] = useState(false);
  const [roulettePreviewLabel, setRoulettePreviewLabel] = useState<string>('');
  const [freezeUsed, setFreezeUsed] = useState(false);
  const [swapUsed, setSwapUsed] = useState(false);
  const [doubleBetUsed, setDoubleBetUsed] = useState(false);
  const [freezeSecondsLeft, setFreezeSecondsLeft] = useState(0);
  const [swapTileMode, setSwapTileMode] = useState(false);
  const [doubleBetActive, setDoubleBetActive] = useState(false);
  const [llaveStatus, setLlaveStatus] = useState<'locked' | 'unlocked' | 'used'>('locked');
  const [llaveChallenge, setLlaveChallenge] = useState<LlaveWordChallenge | null>(null);
  const [llaveLoading, setLlaveLoading] = useState(false);
  const [llaveNotice, setLlaveNotice] = useState<string | null>(null);
  const [llaveGuess, setLlaveGuess] = useState('');
  const [llaveAttempts, setLlaveAttempts] = useState<string[]>([]);
  const [llaveSkipBusy, setLlaveSkipBusy] = useState(false);
  const [usedLlaveWords, setUsedLlaveWords] = useState<string[]>([]);
  const [matchFinished, setMatchFinished] = useState(false);
  const [isRoundActive, setIsRoundActive] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [awaitingVowels, setAwaitingVowels] = useState(false);
  const [duelTurn, setDuelTurn] = useState<1 | 2>(1);
  const [duelCurtain, setDuelCurtain] = useState(false);
  const [p1PendingResult, setP1PendingResult] =
    useState<PendingDuelResult | null>(null);

  const effectiveTimeLimit = resolvePhaseTimeLimit(
    settings,
    phase,
    mode,
    chaosModifier,
    bombaTimePool,
  );
  const [timeLeft, setTimeLeft] = useState(effectiveTimeLimit);
  const [maxTime, setMaxTime] = useState(effectiveTimeLimit);
  const [extraTimeUsed, setExtraTimeUsed] = useState(false);
  const timeLeftRef = useRef(timeLeft);
  useEffect(() => {
    timeLeftRef.current = timeLeft;
  }, [timeLeft]);

  useEffect(() => {
    onStageStateChange?.({ mode, phase });
  }, [mode, phase, onStageStateChange]);

  const [targetNumber, setTargetNumber] = useState<number | null>(null);
  const [initialNumbers, setInitialNumbers] = useState<number[]>([]);
  const [cifrasTiles, setCifrasTiles] = useState<CifrasTile[]>([]);
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [selectedOp, setSelectedOp] = useState<CifrasOperator | null>(null);
  const [cifrasSteps, setCifrasSteps] = useState<CifrasStepRecord[]>([]);
  const [cifrasError, setCifrasError] = useState<string | null>(null);
  const [digitBuffer, setDigitBuffer] = useState('');
  const [submittedCifrasTileId, setSubmittedCifrasTileId] = useState<
    string | null
  >(null);
  const [draggingCifrasTileId, setDraggingCifrasTileId] = useState<
    string | null
  >(null);
  const [isAnswerDropOver, setIsAnswerDropOver] = useState(false);

  const [letrasTiles, setLetrasTiles] = useState<LetrasTile[]>([]);
  const [wordDraftIds, setWordDraftIds] = useState<string[]>([]);
  const [accentedTileId, setAccentedTileId] = useState<string | null>(null);
  const [tildeDrag, setTildeDrag] = useState<{
    active: boolean;
    x: number;
    y: number;
    hoverTileId: string | null;
    hoverBase: string | null;
    hoverValidVowel: boolean;
  } | null>(null);
  const [tildeFeedback, setTildeFeedback] = useState<{
    msg: string;
    kind: 'ok' | 'err';
  } | null>(null);
  const [hintText, setHintText] = useState<string | null>(null);
  const [hintLevel, setHintLevel] = useState(0);
  const [cachedRackMatches, setCachedRackMatches] = useState<
    RackWordMatch[] | null
  >(null);
  const [outcome, setOutcome] = useState<RoundOutcome | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [savedPuzzleDone, setSavedPuzzleDone] = useState(false);
  const [revealOptimalSolution, setRevealOptimalSolution] = useState(false);
  const [verifyState, setVerifyState] =
    useState<RoundVerifyState | null>(null);
  const verifyAbortRef = useRef(0);
  const tildeDragMovedRef = useRef(false);
  const outcomeCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!outcome) return;
    const t = window.setTimeout(() => {
      outcomeCardRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }, 120);
    return () => window.clearTimeout(t);
  }, [outcome]);

  const isUltraHardLetras =
    phase === 'letras' &&
    (mode === 'ultra_hard' ||
      settings.ultraHardLetras ||
      (mode === 'ruleta_caos' && chaosModifier?.id === 'ultra_tilde'));

  const isMultiRoundMatch =
    mode === 'partida' ||
    mode === 'duelo_cpu' ||
    mode === 'duelo_local' ||
    mode === 'duelo_final' ||
    mode === 'ronda_final' ||
    mode === 'la_llave' ||
    mode === 'gran_experto' ||
    mode === 'maraton';
  const totalRounds = isMultiRoundMatch
    ? mode === 'ronda_final'
      ? 4
      : mode === 'la_llave'
        ? 5
        : mode === 'gran_experto'
          ? 6
          : mode === 'maraton'
            ? 10
            : settings.roundsPerMatch
    : 0;
  const isLlaveEnigmaPhase = mode === 'la_llave' && roundNum === 1;

  const recommendedModes = useMemo(() => {
    const priorityOrder: GameMode[] =
      mode === 'la_llave'
        ? ['ronda_final', 'duelo_final', 'supervivencia', 'blitz']
        : ['la_llave', 'ronda_final', 'duelo_final', 'supervivencia', 'blitz', 'partida'];
    const ordered = priorityOrder
      .filter((id) => id !== mode)
      .map((id) => GAME_MODES_CATALOG.find((m) => m.id === id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    for (const item of GAME_MODES_CATALOG) {
      if (item.id !== mode && !ordered.some((o) => o.id === item.id)) {
        ordered.push(item);
      }
    }
    return ordered.slice(0, 3);
  }, [mode]);

  const wordDraft = useMemo(() => {
    const map = new Map(letrasTiles.map((t) => [t.id, t.letter]));
    return wordDraftIds
      .map((id) => {
        const base = map.get(id) ?? '';
        if (isUltraHardLetras && id === accentedTileId) {
          return ACCENTED_VOWELS[base] ?? base;
        }
        return base;
      })
      .join('');
  }, [letrasTiles, wordDraftIds, isUltraHardLetras, accentedTileId]);

  const submittedCifrasTile = useMemo(() => {
    if (!submittedCifrasTileId) return null;
    return (
      cifrasTiles.find((t) => t.id === submittedCifrasTileId && !t.used) ?? null
    );
  }, [cifrasTiles, submittedCifrasTileId]);

  const submittedCifrasDiff = useMemo(() => {
    if (!submittedCifrasTile || targetNumber === null) return null;
    return Math.abs(submittedCifrasTile.val - targetNumber);
  }, [submittedCifrasTile, targetNumber]);

  const submitRef = useRef<(fromTimeout?: boolean) => void>(() => {});

  useEffect(() => {
    if (!isRoundActive && !awaitingVowels && !duelCurtain) {
      setTimeLeft(effectiveTimeLimit);
      setMaxTime(effectiveTimeLimit);
    }
  }, [effectiveTimeLimit, isRoundActive, awaitingVowels, duelCurtain]);

  useEffect(() => {
    if (freezeSecondsLeft <= 0 || !isRoundActive || isPaused || duelCurtain) {
      return;
    }
    const id = window.setInterval(() => {
      setFreezeSecondsLeft((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [freezeSecondsLeft, isRoundActive, isPaused, duelCurtain]);

  useEffect(() => {
    if (
      !isRoundActive ||
      isPaused ||
      duelCurtain ||
      effectiveTimeLimit === 0 ||
      freezeSecondsLeft > 0
    )
      return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          if (soundEngine.isCountdownTrackPlaying()) {
            soundEngine.finishRoundTrackNaturally();
          } else {
            soundEngine.stopRoundTrack();
            soundEngine.play('gong');
          }
          setTimeout(() => submitRef.current(true), 0);
          return 0;
        }
        const next = prev - 1;
        if (!soundEngine.isRoundTrackPlaying()) {
          if (next <= settings.timerUrgencyThreshold) {
            soundEngine.play('urgent');
          } else if (settings.tickAudioEnabled) {
            soundEngine.play('tick');
          }
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [
    isRoundActive,
    isPaused,
    duelCurtain,
    effectiveTimeLimit,
    freezeSecondsLeft,
    settings.timerUrgencyThreshold,
    settings.tickAudioEnabled,
  ]);

  useEffect(() => {
    soundEngine.syncRoundAudio({
      phase,
      timeLeft,
      configuredDuration: effectiveTimeLimit,
      isRoundActive: isRoundActive && !duelCurtain,
      isPaused,
      isFrozen: freezeSecondsLeft > 0,
    });
  }, [
    phase,
    timeLeft,
    effectiveTimeLimit,
    isRoundActive,
    isPaused,
    duelCurtain,
    freezeSecondsLeft,
  ]);

  useEffect(() => {
    if (!tildeFeedback) return;
    const t = window.setTimeout(() => setTildeFeedback(null), 2600);
    return () => window.clearTimeout(t);
  }, [tildeFeedback]);

  useEffect(() => {
    if (!tildeDrag?.active) return;

    const findTileAtPoint = (clientX: number, clientY: number) => {
      if (typeof document === 'undefined') return null;
      const elements = document.elementsFromPoint(clientX, clientY);
      for (const el of elements) {
        const tileEl =
          el instanceof HTMLElement
            ? el.closest<HTMLElement>('[data-letras-tile-id]')
            : null;
        if (tileEl) {
          const tileId = tileEl.dataset.letrasTileId ?? null;
          const base = tileEl.dataset.letrasTileBase ?? null;
          if (tileId && base) {
            return {
              tileId,
              base,
              isVowel: Boolean(ACCENTED_VOWELS[base]),
            };
          }
        }
      }
      return null;
    };

    const handlePointerMove = (e: PointerEvent) => {
      tildeDragMovedRef.current = true;
      const hit = findTileAtPoint(e.clientX, e.clientY);
      setTildeDrag({
        active: true,
        x: e.clientX,
        y: e.clientY,
        hoverTileId: hit?.tileId ?? null,
        hoverBase: hit?.base ?? null,
        hoverValidVowel: Boolean(hit?.isVowel),
      });
    };

    const handlePointerUp = (e: PointerEvent) => {
      const hit = findTileAtPoint(e.clientX, e.clientY);
      if (hit) {
        if (hit.isVowel) {
          setAccentedTileId(hit.tileId);
          soundEngine.play('wildcard');
          setTildeFeedback({
            msg: `Tilde aplicada: ${hit.base} → ${ACCENTED_VOWELS[hit.base]}`,
            kind: 'ok',
          });
        } else {
          soundEngine.play('error');
          setTildeFeedback({
            msg: `"${hit.base}" es consonante: la tilde solo va en vocales (A, E, I, O, U).`,
            kind: 'err',
          });
        }
      }
      setTildeDrag(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [tildeDrag?.active]);

  const resetBoardVisuals = useCallback((nextTime: number) => {
    verifyAbortRef.current += 1;
    soundEngine.stopRoundTrack();
    setVerifyState(null);
    setIsRoundActive(false);
    setIsPaused(false);
    setAwaitingVowels(false);
    setDuelCurtain(false);
    setTimeLeft(nextTime);
    setMaxTime(nextTime);
    setExtraTimeUsed(false);
    setTargetNumber(null);
    setInitialNumbers([]);
    setCifrasTiles([]);
    setSelectedTileId(null);
    setSelectedOp(null);
    setCifrasSteps([]);
    setCifrasError(null);
    setDigitBuffer('');
    setSubmittedCifrasTileId(null);
    setDraggingCifrasTileId(null);
    setIsAnswerDropOver(false);
    setLetrasTiles([]);
    setWordDraftIds([]);
    setAccentedTileId(null);
    setTildeDrag(null);
    setTildeFeedback(null);
    setHintText(null);
    setHintLevel(0);
    setCachedRackMatches(null);
    setOutcome(null);
    setCopiedSummary(false);
    setCopiedCode(false);
    setSavedPuzzleDone(false);
    setRevealOptimalSolution(false);
    setFreezeSecondsLeft(0);
    setSwapTileMode(false);
    setDoubleBetActive(false);
    setLastBombaDelta(null);
    setLlaveGuess('');
    setLlaveAttempts([]);
    setLlaveNotice(null);
    setLlaveLoading(false);
    setLlaveSkipBusy(false);
  }, []);

  useEffect(() => {
    return () => {
      verifyAbortRef.current += 1;
      soundEngine.stopRoundTrack();
    };
  }, []);

  const lastInitialModeRef = useRef<GameMode>(initialMode);

  const handleSwitchToMode = useCallback(
    (nextMode: GameMode) => {
      soundEngine.play('tick');
      const nextPhase: GamePhase =
        nextMode === 'letras' ||
        nextMode === 'la_llave' ||
        nextMode === 'ultra_hard'
          ? 'letras'
          : 'cifras';
      lastInitialModeRef.current = nextMode;
      setMode(nextMode);
      setPhase(nextPhase);
      setRoundNum(1);
      setP1Score(0);
      setP2Score(0);
      setBlitzStreak(0);
      setSurvivalLives(3);
      setSurvivalRoundsCleared(0);
      setBombaTimePool(35);
      setChaosModifier(null);
      setRouletteSpinning(false);
      setFreezeUsed(false);
      setSwapUsed(false);
      setDoubleBetUsed(false);
      setLlaveStatus('locked');
      setLlaveChallenge(null);
      setMatchFinished(false);
      setDuelTurn(1);
      setP1PendingResult(null);
      resetBoardVisuals(resolvePhaseTimeLimit(settings, nextPhase, nextMode, null, 35));
      onSwitchMode?.(nextMode);
    },
    [onSwitchMode, resetBoardVisuals, settings],
  );

  useEffect(() => {
    if (lastInitialModeRef.current === initialMode) return;
    lastInitialModeRef.current = initialMode;
    if (pendingPuzzle) return;
    const nextPhase: GamePhase =
      initialMode === 'letras' ||
      initialMode === 'la_llave' ||
      initialMode === 'ultra_hard'
        ? 'letras'
        : 'cifras';
    setMode(initialMode);
    setPhase(nextPhase);
    setRoundNum(1);
    setP1Score(0);
    setP2Score(0);
    setBlitzStreak(0);
    setSurvivalLives(3);
    setSurvivalRoundsCleared(0);
    setBombaTimePool(35);
    setChaosModifier(null);
    setRouletteSpinning(false);
    setFreezeUsed(false);
    setSwapUsed(false);
    setDoubleBetUsed(false);
    setLlaveStatus('locked');
    setLlaveChallenge(null);
    setMatchFinished(false);
    setDuelTurn(1);
    setP1PendingResult(null);
    resetBoardVisuals(resolvePhaseTimeLimit(settings, nextPhase, initialMode, null, 35));
  }, [
    initialMode,
    pendingPuzzle,
    resetBoardVisuals,
    settings,
  ]);

  const dealCifrasTurn = useCallback(
    (
      nums: number[],
      tgt: number,
      modeOverride?: GameMode,
      chaosOverride?: ChaosModifier | null,
    ) => {
      const activeMode = modeOverride ?? mode;
      const activeChaos =
        chaosOverride !== undefined ? chaosOverride : chaosModifier;
      const roundDuration = resolvePhaseTimeLimit(
        settings,
        'cifras',
        activeMode,
        activeChaos,
        bombaTimePool,
      );
      setTargetNumber(tgt);
      setInitialNumbers(nums);
      setCifrasTiles(
        nums.map((n, idx) => ({
          id: `c_${idx}`,
          val: n,
          isOriginal: true,
          used: false,
        })),
      );
      setSelectedTileId(null);
      setSelectedOp(null);
      setCifrasSteps([]);
      setCifrasError(null);
      setDigitBuffer('');
      setSubmittedCifrasTileId(null);
      setDraggingCifrasTileId(null);
      setIsAnswerDropOver(false);
      setHintText(null);
      setHintLevel(0);
      setTimeLeft(roundDuration);
      setMaxTime(roundDuration);
      setExtraTimeUsed(false);
      setIsRoundActive(true);
      setIsPaused(false);
      soundEngine.play('shuffle');
      soundEngine.play('roundStart');
      soundEngine.startRoundTrack('cifras', roundDuration);
      soundEngine.speak(
        `Prueba de cifras. Objetivo ${tgt}.`,
        settings.speechEnabled,
      );
    },
    [bombaTimePool, chaosModifier, mode, settings],
  );

  const dealLetrasTurn = useCallback(
    (
      letters: string[],
      modeOverride?: GameMode,
      chaosOverride?: ChaosModifier | null,
    ) => {
      const activeMode = modeOverride ?? mode;
      const activeChaos =
        chaosOverride !== undefined ? chaosOverride : chaosModifier;
      const roundDuration = resolvePhaseTimeLimit(
        settings,
        'letras',
        activeMode,
        activeChaos,
        bombaTimePool,
      );
      setLetrasTiles(
        letters.map((letter, idx) => ({
          id: `l_${idx}_${letter}`,
          letter: normalizeWord(letter),
          used: false,
        })),
      );
      setWordDraftIds([]);
      setAccentedTileId(null);
      setTildeDrag(null);
      setTildeFeedback(null);
      setHintText(null);
      setHintLevel(0);
      setCachedRackMatches(null);
      setAwaitingVowels(false);
      setTimeLeft(roundDuration);
      setMaxTime(roundDuration);
      setExtraTimeUsed(false);
      setIsRoundActive(true);
      setIsPaused(false);
      soundEngine.play('shuffle');
      soundEngine.play('roundStart');
      soundEngine.startRoundTrack('letras', roundDuration);
      soundEngine.speak(
        `Prueba de letras. ${letters.length} fichas disponibles.`,
        settings.speechEnabled,
      );
    },
    [bombaTimePool, chaosModifier, mode, settings],
  );

  useEffect(() => {
    if (!pendingPuzzle) return;
    soundEngine.play('gong');
    const targetMode: GameMode =
      pendingPuzzle.phase === 'cifras' ? 'cifras' : 'letras';
    setMode(targetMode);
    setPhase(pendingPuzzle.phase);
    setRoundNum(1);
    setP1Score(0);
    setP2Score(0);
    setBlitzStreak(0);
    setMatchFinished(false);
    setDuelTurn(1);
    setP1PendingResult(null);
    resetBoardVisuals(
      resolvePhaseTimeLimit(settings, pendingPuzzle.phase, targetMode),
    );

    if (
      pendingPuzzle.phase === 'cifras' &&
      pendingPuzzle.target !== undefined &&
      pendingPuzzle.numbers
    ) {
      dealCifrasTurn(pendingPuzzle.numbers, pendingPuzzle.target, targetMode);
    } else if (pendingPuzzle.phase === 'letras' && pendingPuzzle.letters) {
      dealLetrasTurn(pendingPuzzle.letters, targetMode);
    }
    onClearPendingPuzzle?.();
  }, [
    pendingPuzzle,
    onClearPendingPuzzle,
    resetBoardVisuals,
    settings,
    dealCifrasTurn,
    dealLetrasTurn,
  ]);

  const loadLlaveEnigmaChallenge = useCallback(async () => {
    setLlaveLoading(true);
    setLlaveNotice(null);
    setLlaveGuess('');
    setLlaveAttempts([]);
    setLlaveChallenge(null);

    const apiRes = await fetchLlaveWordViaApi(usedLlaveWords);
    let picked: LlaveWordChallenge;
    if (apiRes.ok) {
      picked = {
        word: apiRes.word,
        length: apiRes.length,
        definition: apiRes.definition,
      };
    } else {
      const remaining = FALLBACK_LLAVE_WORDS.filter(
        (item) => !usedLlaveWords.includes(item.word),
      );
      const pool = remaining.length > 0 ? remaining : FALLBACK_LLAVE_WORDS;
      picked = pool[Math.floor(Math.random() * pool.length)];
      setLlaveNotice('API sin conexión: usando palabra local de respaldo.');
    }

    setUsedLlaveWords((prev) => [...prev.slice(-14), picked.word]);
    setLlaveChallenge(picked);
    setLlaveLoading(false);
    const roundDuration = resolvePhaseTimeLimit(settings, 'letras', 'la_llave');
    setTimeLeft(roundDuration);
    setMaxTime(roundDuration);
    setExtraTimeUsed(false);
    setIsRoundActive(true);
    setIsPaused(false);
    soundEngine.startRoundTrack('letras', roundDuration);
    soundEngine.speak(
      `Prueba de La Llave. Palabra de ${picked.length} letras.`,
      settings.speechEnabled,
    );
  }, [settings, usedLlaveWords]);

  const dealPhaseTurn = useCallback(
    (
      targetPhase: GamePhase,
      nextRoundNum: number,
      chaosMod: ChaosModifier | null,
    ) => {
      if (targetPhase === 'cifras') {
        const isExtreme = mode === 'cifras_extremas';
        const isGiantMod = mode === 'ruleta_caos' && chaosMod?.id === 'giant_target';
        const { target, numbers } = generateCifrasRound({
          largeCount: isExtreme
            ? Math.random() < 0.5
              ? 3
              : 4
            : mode === 'gran_experto'
              ? Math.max(
                  2,
                  settings.largeNumbersCount < 0
                    ? 3
                    : settings.largeNumbersCount,
                )
              : settings.largeNumbersCount,
          expertRange:
            settings.expertTargetRange ||
            mode === 'gran_experto' ||
            (mode === 'supervivencia' && nextRoundNum >= 4),
          minTarget: isExtreme || isGiantMod ? 500 : undefined,
          maxTarget: isExtreme ? 2999 : isGiantMod ? 1999 : undefined,
        });
        dealCifrasTurn(numbers, target, mode, chaosMod);
      } else if (
        mode === 'ruleta_caos' &&
        chaosMod?.id === 'seven_vowels'
      ) {
        const letters = dictionaryEngine.generateLetrasRack(7);
        dealLetrasTurn(letters, mode, chaosMod);
      } else if (
        settings.defaultVowelsCount >= 3 &&
        settings.defaultVowelsCount <= 6
      ) {
        const letters = dictionaryEngine.generateLetrasRack(
          settings.defaultVowelsCount,
        );
        dealLetrasTurn(letters, mode, chaosMod);
      } else {
        setAwaitingVowels(true);
      }
    },
    [dealCifrasTurn, dealLetrasTurn, mode, settings],
  );

  const startRound = () => {
    if (rouletteSpinning) return;
    let nextRound = roundNum;
    let nextPhase: GamePhase = phase;
    let nextBombaPool = bombaTimePool;

    if (matchFinished) {
      setP1Score(0);
      setP2Score(0);
      setBlitzStreak(0);
      setSurvivalLives(3);
      setSurvivalRoundsCleared(0);
      nextBombaPool = 35;
      setBombaTimePool(35);
      setChaosModifier(null);
      setFreezeUsed(false);
      setSwapUsed(false);
      setDoubleBetUsed(false);
      setLlaveStatus('locked');
      setLlaveChallenge(null);
      setMatchFinished(false);
      nextRound = 1;
      nextPhase =
        mode === 'letras' || mode === 'la_llave' || mode === 'ultra_hard'
          ? 'letras'
          : 'cifras';
      setRoundNum(1);
      setPhase(nextPhase);
    } else if (outcome) {
      if (mode === 'supervivencia' && survivalLives <= 0) {
        setMatchFinished(true);
        onRecordSurvivalBest?.(survivalRoundsCleared);
        onRecordMatchEnd('solo');
        soundEngine.play('defeat');
        return;
      }

      if (mode === 'bomba_tiempo' && bombaTimePool <= 0) {
        setMatchFinished(true);
        onRecordBombaBest?.(p1Score);
        onRecordMatchEnd('solo');
        soundEngine.play(p1Score >= 40 ? 'victory' : 'defeat');
        return;
      }

      nextRound = roundNum + 1;
      if (isMultiRoundMatch && nextRound > totalRounds) {
        setMatchFinished(true);
        const wonMatch = p1Score > p2Score;
        if (mode === 'duelo_cpu' || mode === 'duelo_final') {
          onRecordMatchEnd(
            wonMatch ? 'win' : p1Score < p2Score ? 'loss' : 'draw',
          );
          if (mode === 'duelo_final') {
            onRecordDueloFinalWin?.(wonMatch);
          }
          soundEngine.play(
            wonMatch ? 'victory' : p1Score < p2Score ? 'defeat' : 'win',
          );
        } else if (mode === 'duelo_local') {
          onRecordMatchEnd('solo');
          soundEngine.play(p1Score === p2Score ? 'win' : 'victory');
        } else if (mode === 'ronda_final') {
          onRecordMatchEnd('solo');
          soundEngine.play(p1Score >= 50 ? 'victory' : 'defeat');
        } else if (mode === 'la_llave') {
          onRecordMatchEnd('solo');
          soundEngine.play(
            llaveStatus !== 'locked'
              ? 'victory'
              : p1Score > 0
                ? 'win'
                : 'defeat',
          );
        } else {
          onRecordMatchEnd('solo');
          soundEngine.play(p1Score > 0 ? 'victory' : 'defeat');
        }
        return;
      }
      setRoundNum(nextRound);
      if (
        isMultiRoundMatch ||
        mode === 'blitz' ||
        mode === 'supervivencia' ||
        mode === 'ruleta_caos' ||
        mode === 'bomba_tiempo'
      ) {
        nextPhase = phase === 'cifras' ? 'letras' : 'cifras';
        setPhase(nextPhase);
      }
    }

    soundEngine.play('gong');
    setDuelTurn(1);
    setP1PendingResult(null);
    resetBoardVisuals(
      resolvePhaseTimeLimit(settings, nextPhase, mode, null, nextBombaPool),
    );

    if (mode === 'la_llave' && nextRound === 1) {
      void loadLlaveEnigmaChallenge();
      return;
    }

    if (mode === 'ruleta_caos') {
      const pool = CHAOS_MODIFIERS.filter(
        (m) => m.phaseScope === 'both' || m.phaseScope === nextPhase,
      );
      const picked = pool[Math.floor(Math.random() * pool.length)];
      setRouletteSpinning(true);
      setChaosModifier(null);
      let step = 0;
      const spinInterval = window.setInterval(() => {
        const preview = pool[step % pool.length];
        setRoulettePreviewLabel(preview.label);
        soundEngine.play('rouletteTick');
        step += 1;
        if (step >= 6) {
          window.clearInterval(spinInterval);
          setRouletteSpinning(false);
          setChaosModifier(picked);
          soundEngine.play('rouletteWin');
          dealPhaseTurn(nextPhase, nextRound, picked);
        }
      }, 130);
      return;
    }

    setChaosModifier(null);
    dealPhaseTurn(nextPhase, nextRound, null);
  };

  const handleChooseVowels = (numVowels: number) => {
    soundEngine.play('tile');
    const letters = dictionaryEngine.generateLetrasRack(numVowels);
    dealLetrasTurn(letters, mode, chaosModifier);
  };

  const handleStartDuelTurn2 = () => {
    soundEngine.play('gong');
    setDuelCurtain(false);
    setDuelTurn(2);
    if (phase === 'cifras' && targetNumber !== null) {
      dealCifrasTurn(initialNumbers, targetNumber);
    } else {
      const letters = letrasTiles.map((t) => t.letter);
      dealLetrasTurn(letters);
    }
  };

  const handleSelectCifrasTile = useCallback(
    (tileId: string) => {
      if (!isRoundActive || isPaused || duelCurtain) return;
      if (tileId === submittedCifrasTileId) return;
      const tile = cifrasTiles.find((t) => t.id === tileId && !t.used);
      if (!tile) return;
      setCifrasError(null);
      setDigitBuffer('');

      if (selectedTileId === null) {
        soundEngine.play('tick');
        setSelectedTileId(tileId);
        return;
      }
      if (selectedTileId === tileId) {
        soundEngine.play('tick');
        setSelectedTileId(null);
        setSelectedOp(null);
        return;
      }
      if (selectedOp === null) {
        soundEngine.play('tick');
        setSelectedTileId(tileId);
        return;
      }

      const t1 = cifrasTiles.find((t) => t.id === selectedTileId);
      if (!t1) return;
      const evalRes = evaluateCifrasOperation(t1.val, selectedOp, tile.val);
      if (!evalRes.ok) {
        soundEngine.play('error');
        setCifrasError(evalRes.reason);
        setSelectedOp(null);
        return;
      }

      soundEngine.play('tile');
      const resultId = `res_${Date.now()}_${cifrasSteps.length}`;
      const stepText = `${t1.val} ${formatOpSymbol(selectedOp)} ${tile.val} = ${evalRes.result}`;

      setCifrasTiles((prev) => [
        ...prev.map((t) =>
          t.id === t1.id || t.id === tile.id ? { ...t, used: true } : t,
        ),
        { id: resultId, val: evalRes.result, isOriginal: false, used: false },
      ]);
      setCifrasSteps((prev) => [
        ...prev,
        {
          id: resultId,
          a: t1.val,
          op: selectedOp,
          b: tile.val,
          result: evalRes.result,
          tileAId: t1.id,
          tileBId: tile.id,
          resultTileId: resultId,
          text: stepText,
        },
      ]);
      setSelectedTileId(null);
      setSelectedOp(null);
    },
    [
      isRoundActive,
      isPaused,
      duelCurtain,
      cifrasTiles,
      selectedTileId,
      selectedOp,
      cifrasSteps.length,
      submittedCifrasTileId,
    ],
  );

  const handleDockCifrasAnswerTile = useCallback(
    (tileId: string) => {
      if (!isRoundActive || isPaused || duelCurtain) return;
      const tile = cifrasTiles.find((t) => t.id === tileId && !t.used);
      if (!tile) return;
      soundEngine.play('tile');
      setCifrasError(null);
      setDigitBuffer('');
      setSubmittedCifrasTileId(tileId);
      if (selectedTileId === tileId) {
        setSelectedTileId(null);
        setSelectedOp(null);
      }
    },
    [isRoundActive, isPaused, duelCurtain, cifrasTiles, selectedTileId],
  );

  const handleClearCifrasAnswerTile = useCallback(() => {
    if (!isRoundActive || isPaused || duelCurtain || !submittedCifrasTileId)
      return;
    soundEngine.play('undo');
    setSubmittedCifrasTileId(null);
  }, [isRoundActive, isPaused, duelCurtain, submittedCifrasTileId]);

  const handleApplyOp = useCallback(
    (op: CifrasOperator) => {
      if (!isRoundActive || isPaused || duelCurtain || selectedTileId === null)
        return;
      soundEngine.play('tick');
      setCifrasError(null);
      setSelectedOp(op);
    },
    [isRoundActive, isPaused, duelCurtain, selectedTileId],
  );

  const handleUndoCifrasStep = useCallback(() => {
    if (
      !isRoundActive ||
      isPaused ||
      duelCurtain ||
      cifrasSteps.length === 0
    ) {
      return;
    }
    soundEngine.play('undo');
    setCifrasError(null);
    const last = cifrasSteps[cifrasSteps.length - 1];
    if (submittedCifrasTileId === last.resultTileId) {
      setSubmittedCifrasTileId(null);
    }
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
    setSelectedTileId(null);
    setSelectedOp(null);
  }, [isRoundActive, isPaused, duelCurtain, cifrasSteps, submittedCifrasTileId]);

  const handleResetCifras = () => {
    if (!isRoundActive || isPaused || duelCurtain) return;
    soundEngine.play('undo');
    setCifrasError(null);
    setSelectedTileId(null);
    setSelectedOp(null);
    setSubmittedCifrasTileId(null);
    setCifrasSteps([]);
    setCifrasTiles((prev) =>
      prev.filter((t) => t.isOriginal).map((t) => ({ ...t, used: false })),
    );
  };

  const handleSelectLetrasTile = useCallback(
    (tileId: string) => {
      if (!isRoundActive || isPaused || duelCurtain) return;
      const targetTile = letrasTiles.find((t) => t.id === tileId && !t.used);
      if (!targetTile) return;

      if (swapTileMode && !swapUsed) {
        const vowels = ['A', 'E', 'I', 'O', 'U', 'A', 'E'];
        const consonants = ['R', 'S', 'T', 'L', 'N', 'C', 'D', 'M', 'P'];
        const isVowel = vowels.includes(targetTile.letter);
        const pool = (isVowel ? vowels : consonants).filter(
          (ch) => ch !== targetTile.letter,
        );
        const nextChar = pool[Math.floor(Math.random() * pool.length)] ?? 'E';
        soundEngine.play('shuffle');
        setLetrasTiles((prev) =>
          prev.map((t) =>
            t.id === tileId
              ? { ...t, letter: nextChar, id: `${t.id}_sw` }
              : t,
          ),
        );
        if (accentedTileId === tileId) setAccentedTileId(null);
        setCachedRackMatches(null);
        setSwapUsed(true);
        setSwapTileMode(false);
        return;
      }

      if (wordDraftIds.length >= 10) {
        return;
      }
      soundEngine.play('tile');
      setLetrasTiles((prev) =>
        prev.map((t) => (t.id === tileId ? { ...t, used: true } : t)),
      );
      setWordDraftIds((prev) => [...prev, tileId]);
    },
    [
      isRoundActive,
      isPaused,
      duelCurtain,
      letrasTiles,
      swapTileMode,
      swapUsed,
      accentedTileId,
      wordDraftIds.length,
    ],
  );

  const handleActivateFreeze = () => {
    if (!isRoundActive || isPaused || duelCurtain || freezeUsed || effectiveTimeLimit === 0)
      return;
    soundEngine.play('freeze');
    setFreezeUsed(true);
    setFreezeSecondsLeft(8);
  };

  const handleActivateSwap = () => {
    if (
      !isRoundActive ||
      isPaused ||
      duelCurtain ||
      swapUsed ||
      phase !== 'letras'
    )
      return;
    soundEngine.play('tick');
    setSwapTileMode((prev) => !prev);
  };

  const handleActivateDoubleBet = () => {
    if (!isRoundActive || isPaused || duelCurtain || doubleBetUsed) return;
    soundEngine.play('betDouble');
    setDoubleBetUsed(true);
    setDoubleBetActive(true);
  };

  const handleRemoveLastLetter = useCallback(() => {
    if (
      !isRoundActive ||
      isPaused ||
      duelCurtain ||
      wordDraftIds.length === 0
    ) {
      return;
    }
    soundEngine.play('undo');
    const lastId = wordDraftIds[wordDraftIds.length - 1];
    setWordDraftIds((prev) => prev.slice(0, -1));
    setLetrasTiles((prev) =>
      prev.map((t) => (t.id === lastId ? { ...t, used: false } : t)),
    );
  }, [isRoundActive, isPaused, duelCurtain, wordDraftIds]);

  const handleRemoveLetterAt = (index: number) => {
    if (!isRoundActive || isPaused || duelCurtain) return;
    soundEngine.play('undo');
    const idToRestore = wordDraftIds[index];
    setWordDraftIds((prev) => prev.filter((_, idx) => idx !== index));
    setLetrasTiles((prev) =>
      prev.map((t) => (t.id === idToRestore ? { ...t, used: false } : t)),
    );
  };

  const handleResetWord = () => {
    if (!isRoundActive || isPaused || duelCurtain) return;
    soundEngine.play('undo');
    setWordDraftIds([]);
    setLetrasTiles((prev) => prev.map((t) => ({ ...t, used: false })));
  };

  const handleShuffleRack = useCallback(() => {
    if (!isRoundActive || isPaused || duelCurtain) return;
    soundEngine.play('tick');
    setLetrasTiles((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
  }, [isRoundActive, isPaused, duelCurtain]);

  const handleHint = async () => {
    if (!isRoundActive || isPaused || duelCurtain || !settings.allowHintsWildcard)
      return;
    soundEngine.play('wildcard');
    if (phase === 'cifras' && targetNumber !== null) {
      const sol = solveCifras(initialNumbers, targetNumber);
      if (sol.steps.length > 0) {
        const stepIdx = Math.min(hintLevel, sol.steps.length - 1, 2);
        setHintText(`Pista ${stepIdx + 1}/3: ${sol.steps[stepIdx].text}`);
        setHintLevel((h) => Math.min(3, h + 1));
      } else {
        setHintText('El número objetivo ya se encuentra entre las fichas.');
      }
    } else if (phase === 'letras') {
      let matches = cachedRackMatches;
      if (!matches) {
        setHintText('Consultando pista a la API de Gemini…');
        const res = await solveRackViaApi(letrasTiles.map((t) => t.letter));
        if (res.ok) {
          matches = res.bestWords;
        } else {
          await dictionaryEngine.ensureLoaded();
          matches = dictionaryEngine.findValidWordsForRack(
            letrasTiles.map((t) => t.letter),
            12,
          );
          if (matches.length === 0) {
            setHintText(res.error);
            return;
          }
        }
        setCachedRackMatches(matches);
      }

      if (matches.length > 0) {
        const top = matches[0];
        if (hintLevel === 0) {
          setHintText(
            `Pista 1/3: existe una palabra de ${top.length} letras que empieza por "${top.word[0]}".`,
          );
          setHintLevel(1);
        } else if (hintLevel === 1) {
          setHintText(
            `Pista 2/3: ${top.length} letras, comienza por "${top.word.slice(0, 2)}…" (${top.detail}).`,
          );
          setHintLevel(2);
        } else {
          const masked = top.word
            .split('')
            .map((ch, idx) =>
              idx < 2 ||
              idx === top.word.length - 1 ||
              ['A', 'E', 'I', 'O', 'U'].includes(ch)
                ? ch
                : '·',
            )
            .join(' ');
          setHintText(`Pista 3/3: esquema ${masked}`);
          setHintLevel(3);
        }
      } else {
        setHintText('No hay palabras largas detectadas en este atril.');
      }
    }
  };

  const commitRoundOutcome = useCallback(
    (
      answerStr: string,
      basePoints: number,
      detailStr: string,
      isPerfect: boolean,
      apiExtras?: {
        bestWords?: RackWordMatch[];
        cpuPlay?: CpuLetrasPlay;
      },
    ) => {
      let pts = basePoints;
      let resolvedDetail = detailStr;

      if (mode === 'ronda_final') {
        pts = pts * 2;
        if (pts > 0) {
          resolvedDetail = `${detailStr} · ×2 Ronda Final`;
        }
      } else if (mode === 'gran_experto') {
        if (phase === 'letras' && basePoints > 0 && basePoints < 6) {
          pts = 0;
          resolvedDetail = 'Modo Experto requiere al menos 6 letras.';
        } else if (phase === 'letras' && basePoints >= 6) {
          pts = basePoints + 3;
          resolvedDetail = `${detailStr} (+3 bonus Experto)`;
        }
      } else if (mode === 'cifras_extremas' && phase === 'cifras' && pts > 0) {
        const allOriginalUsed =
          cifrasTiles.filter((t) => t.isOriginal && !t.used).length === 0;
        if (allOriginalUsed) {
          pts += 5;
          resolvedDetail = `${resolvedDetail} · +5 (6 fichas usadas)`;
        }
      } else if (mode === 'ruleta_caos' && chaosModifier && pts > 0) {
        if (chaosModifier.id === 'double_pts') {
          pts = pts * 2;
          resolvedDetail = `${resolvedDetail} · ×2 Ruleta`;
        } else if (chaosModifier.id === 'turbo_20s') {
          pts += 4;
          resolvedDetail = `${resolvedDetail} · +4 Turbo`;
        } else if (chaosModifier.id === 'giant_target') {
          pts += 5;
          resolvedDetail = `${resolvedDetail} · +5 Gigante`;
        } else if (chaosModifier.id === 'ultra_tilde') {
          pts += 3;
          resolvedDetail = `${resolvedDetail} · +3 Tilde`;
        } else if (
          chaosModifier.id === 'pleno_bonus' &&
          (isPerfect || (phase === 'letras' && basePoints >= 7))
        ) {
          pts += 8;
          resolvedDetail = `${resolvedDetail} · +8 Pleno`;
        } else if (chaosModifier.id === 'no_hints') {
          pts += 5;
          resolvedDetail = `${resolvedDetail} · +5 Sin Pistas`;
        }
      }

      if (doubleBetActive) {
        if (pts > 0) {
          pts = pts * 2;
          resolvedDetail = `${resolvedDetail} · Apuesta ×2`;
        } else {
          pts = 0;
          resolvedDetail = `${resolvedDetail} · Apuesta ×2 fallida`;
        }
      }

      if (mode === 'bomba_tiempo') {
        const remainingClock = timeLeftRef.current;
        const gainedSec =
          isPerfect || (phase === 'letras' && basePoints >= 7)
            ? 10
            : pts > 0
              ? 6
              : 0;
        const nextPool =
          remainingClock <= 0 && pts <= 0
            ? 0
            : Math.max(0, remainingClock + gainedSec);
        setBombaTimePool(nextPool);
        setLastBombaDelta(
          nextPool <= 0
            ? '0s restantes (Bomba detonada)'
            : gainedSec > 0
              ? `+${gainedSec}s · Quedan ${nextPool}s`
              : `Sin bonus · Quedan ${nextPool}s`,
        );
        if (nextPool <= 0) {
          onRecordBombaBest?.(p1Score + pts);
        }
      }

      if (mode === 'blitz' || mode === 'supervivencia') {
        if (pts > 0) {
          const nextStreak = blitzStreak + 1;
          setBlitzStreak(nextStreak);
          if (nextStreak >= 5) pts = Math.round(pts * 2);
          else if (nextStreak >= 3) pts = Math.round(pts * 1.5);
          if (mode === 'supervivencia') {
            setSurvivalRoundsCleared((r) => r + 1);
          }
        } else {
          setBlitzStreak(0);
          if (mode === 'supervivencia') {
            soundEngine.play('lifeLost');
            setSurvivalLives((l) => Math.max(0, l - 1));
          }
        }
      }

      if (mode === 'duelo_local' && duelTurn === 1) {
        soundEngine.play('tick');
        setP1PendingResult({
          answer: answerStr,
          points: pts,
          detail: detailStr,
          isPerfect,
        });
        setDuelCurtain(true);
        return;
      }

      let cifrasSolution: CifrasSolution | undefined;
      let letrasMatches: RackWordMatch[] | undefined;
      let bestPossibleStr = '';

      if (phase === 'cifras' && targetNumber !== null) {
        cifrasSolution = solveCifras(initialNumbers, targetNumber);
        bestPossibleStr = `${cifrasSolution.bestValue}${cifrasSolution.exact ? ' (exacto)' : ''}`;
      } else {
        letrasMatches = apiExtras?.bestWords ?? cachedRackMatches ?? [];
        bestPossibleStr = letrasMatches[0]?.word ?? '-';
      }

      if (mode === 'duelo_local' && duelTurn === 2 && p1PendingResult) {
        soundEngine.play(
          p1PendingResult.isPerfect || isPerfect
            ? 'exact'
            : phase === 'letras' && (p1PendingResult.points > 0 || pts > 0)
              ? 'wordHit'
              : 'win',
        );
        setP1Score((s) => s + p1PendingResult.points);
        setP2Score((s) => s + pts);
        setOutcome({
          phase,
          userAnswer: p1PendingResult.answer,
          userPoints: p1PendingResult.points,
          userDetail: p1PendingResult.detail,
          isPerfect: p1PendingResult.isPerfect,
          p2Answer: answerStr,
          p2Points: pts,
          p2Detail: detailStr,
          cifrasSolution,
          letrasMatches,
          selectedMatch: letrasMatches?.[0] ?? null,
        });
        return;
      }

      let cpuAnswer: string | undefined;
      let cpuPoints: number | undefined;
      let cpuDetail: string | undefined;

      if (mode === 'duelo_cpu' || mode === 'duelo_final') {
        const cpuDiff =
          mode === 'duelo_final' ? 'maestro' : settings.cpuDifficulty;
        if (phase === 'cifras' && targetNumber !== null) {
          const cpu = pickCpuCifrasPlay(initialNumbers, targetNumber, cpuDiff);
          cpuAnswer = String(cpu.value);
          cpuPoints = cpu.points;
          cpuDetail = cpu.diff === 0 ? '¡Exacto!' : `a ${cpu.diff}`;
        } else {
          const cpu = apiExtras?.cpuPlay ?? {
            word: '-',
            points: 0,
            detail: 'Sin palabra disponible',
          };
          cpuAnswer = cpu.word;
          cpuPoints = cpu.points;
          cpuDetail = cpu.detail;
        }
        setP2Score((s) => s + (cpuPoints ?? 0));
      }

      if (!(mode === 'supervivencia' && pts === 0)) {
        const lostToCpu =
          (mode === 'duelo_cpu' || mode === 'duelo_final') &&
          (cpuPoints ?? 0) > pts;
        soundEngine.play(
          lostToCpu ? 'defeat' : isPerfect ? 'exact' : pts > 0 ? 'win' : 'tick',
        );
      }
      setP1Score((s) => s + pts);

      if (settings.speechEnabled) {
        soundEngine.speak(
          pts > 0
            ? `${answerStr}. ${pts} puntos.`
            : `Sin puntuación en esta ronda.`,
          true,
        );
      }

      const summary: RoundOutcome = {
        phase,
        userAnswer: answerStr,
        userPoints: pts,
        userDetail: resolvedDetail,
        isPerfect,
        cpuAnswer,
        cpuPoints,
        cpuDetail,
        cifrasSolution,
        letrasMatches,
        selectedMatch: letrasMatches?.[0] ?? null,
      };
      setOutcome(summary);

      onRecordRound({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        mode,
        phase,
        targetOrRack:
          phase === 'cifras'
            ? `Objetivo ${targetNumber}`
            : letrasTiles.map((t) => t.letter).join(''),
        userAnswer: answerStr,
        userPoints: pts,
        cpuAnswer,
        cpuPoints,
        bestPossible: bestPossibleStr,
        isPerfect,
      });

      if (settings.autoSaveNotebookExact && isPerfect && onSavePuzzle) {
        const rackStr = letrasTiles.map((t) => t.letter);
        const shareCode = encodePuzzleCode(
          phase,
          targetNumber,
          initialNumbers,
          rackStr,
        );
        onSavePuzzle({
          id: `auto_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          phase,
          label:
            phase === 'cifras' && targetNumber !== null
              ? `Exacto ${targetNumber}`
              : `Pleno ${answerStr}`,
          target: phase === 'cifras' ? (targetNumber ?? undefined) : undefined,
          numbers: phase === 'cifras' ? [...initialNumbers] : undefined,
          letters: phase === 'letras' ? rackStr : undefined,
          bestPossible: bestPossibleStr,
          shareCode,
          createdAt: Date.now(),
        });
        setSavedPuzzleDone(true);
      }
    },
    [
      mode,
      blitzStreak,
      duelTurn,
      phase,
      targetNumber,
      initialNumbers,
      letrasTiles,
      cifrasTiles,
      chaosModifier,
      doubleBetActive,
      p1Score,
      cachedRackMatches,
      p1PendingResult,
      settings.cpuDifficulty,
      settings.speechEnabled,
      settings.autoSaveNotebookExact,
      onRecordBombaBest,
      onRecordRound,
      onSavePuzzle,
    ],
  );

  const commitRef = useRef(commitRoundOutcome);
  useEffect(() => {
    commitRef.current = commitRoundOutcome;
  }, [commitRoundOutcome]);

  const finishLetrasVerdict = useCallback(
    (
      word: string,
      valid: boolean,
      reason: string,
      apiExtras?: { bestWords?: RackWordMatch[]; cpuPlay?: CpuLetrasPlay },
    ) => {
      setVerifyState(null);
      commitRef.current(
        word,
        valid ? word.length : 0,
        reason,
        valid && word.length >= 9,
        apiExtras,
      );
    },
    [],
  );

  const finishCifrasVerdict = useCallback(
    (
      submittedValue: number,
      points: number,
      label: string,
      exact: boolean,
    ) => {
      setVerifyState(null);
      commitRef.current(String(submittedValue), points, label, exact);
    },
    [],
  );

  const runCifrasVerification = useCallback(
    async (submittedValue: number, target: number, stepsCount: number) => {
      const checkId = ++verifyAbortRef.current;

      const phrase =
        CIFRAS_VERIFICATION_PHRASES[
          Math.floor(Math.random() * CIFRAS_VERIFICATION_PHRASES.length)
        ];

      const delaySecs = Math.max(0, Math.min(5, settings.geminiVerifyDelay));
      const countdownSteps =
        delaySecs > 0
          ? Array.from({ length: delaySecs }, (_, idx) => delaySecs - idx)
          : [];

      if (delaySecs > 0) {
        soundEngine.play('verdictDrumroll');
      }

      for (const sec of countdownSteps) {
        if (verifyAbortRef.current !== checkId) return;
        soundEngine.play('tick');
        setVerifyState({
          kind: 'cifras',
          status: 'countdown',
          submittedValue,
          targetNumber: target,
          countdown: sec,
          phrase,
          waitingApi: false,
        });
        await new Promise((r) => window.setTimeout(r, 1000));
      }

      if (verifyAbortRef.current !== checkId) return;

      const diff = Math.abs(submittedValue - target);
      const scored = scoreCifrasDifference(diff);
      const exact = diff === 0;
      const valid = scored.points > 0;
      const reason = exact
        ? `Tu resultado (${submittedValue}) coincide exactamente con el objetivo ${target}.`
        : valid
          ? `Tu resultado (${submittedValue}) queda a ${diff} ${diff === 1 ? 'unidad' : 'unidades'} del objetivo ${target}.`
          : `Tu resultado (${submittedValue}) queda a ${diff} del objetivo ${target} (máximo permitido: 10).`;

      soundEngine.play(exact ? 'exact' : valid ? 'win' : 'error');
      setVerifyState({
        kind: 'cifras',
        status: 'verdict',
        submittedValue,
        targetNumber: target,
        diff,
        points: scored.points,
        label: scored.label,
        valid,
        exact,
        reason,
        stepsCount,
      });
    },
    [settings.geminiVerifyDelay],
  );

  const runGeminiLetrasVerification = useCallback(
    async (word: string, rack: string[]) => {
      const checkId = ++verifyAbortRef.current;

      const phrase =
        VERIFICATION_PHRASES[
          Math.floor(Math.random() * VERIFICATION_PHRASES.length)
        ];

      const delaySecs = Math.max(0, Math.min(5, settings.geminiVerifyDelay));
      const countdownSteps =
        delaySecs > 0
          ? Array.from({ length: delaySecs }, (_, idx) => delaySecs - idx)
          : [];

      if (delaySecs > 0) {
        soundEngine.play('verdictDrumroll');
      }

      setVerifyState({
        kind: 'letras',
        status: 'countdown',
        word,
        rack,
        countdown: delaySecs,
        phrase,
        waitingApi: delaySecs === 0,
      });

      const cpuDifficulty =
        mode === 'duelo_final'
          ? 'maestro'
          : mode === 'duelo_cpu'
            ? settings.cpuDifficulty
            : undefined;

      const apiPromise = verifyWordViaApi(word, rack, {
        includeSuggestions: true,
        cpuDifficulty,
        strictAccents: isUltraHardLetras,
      });

      for (const sec of countdownSteps) {
        if (verifyAbortRef.current !== checkId) return;
        soundEngine.play('tick');
        setVerifyState({
          kind: 'letras',
          status: 'countdown',
          word,
          rack,
          countdown: sec,
          phrase,
          waitingApi: false,
        });
        await new Promise((r) => window.setTimeout(r, 1000));
      }

      if (verifyAbortRef.current !== checkId) return;
      setVerifyState({
        kind: 'letras',
        status: 'countdown',
        word,
        rack,
        countdown: 0,
        phrase,
        waitingApi: true,
      });

      const result = await apiPromise;
      if (verifyAbortRef.current !== checkId) return;

      if (!result.ok) {
        soundEngine.play('error');
        setVerifyState({
          kind: 'letras',
          status: 'verdict',
          word,
          rack,
          valid: false,
          reason: result.error,
          apiError: result.error,
        });
        return;
      }

      if (result.bestWords) {
        setCachedRackMatches(result.bestWords);
      }

      soundEngine.play(
        result.valid ? (word.length >= 9 ? 'exact' : 'wordHit') : 'error',
      );
      setVerifyState({
        kind: 'letras',
        status: 'verdict',
        word,
        rack,
        valid: result.valid,
        reason: result.reason,
        apiExtras: {
          bestWords: result.bestWords,
          cpuPlay: result.cpuPlay,
        },
      });
    },
    [
      finishLetrasVerdict,
      isUltraHardLetras,
      mode,
      settings.cpuDifficulty,
      settings.geminiVerifyDelay,
    ],
  );

  const runEmptyLetrasVerification = useCallback(
    async (rack: string[], fromTimeout: boolean) => {
      const checkId = ++verifyAbortRef.current;
      const emptyReason: 'timeout' | 'manual' = fromTimeout
        ? 'timeout'
        : 'manual';
      const phrase = fromTimeout
        ? '¡Tiempo agotado! Calculando las mejores palabras del atril…'
        : 'Ronda cerrada sin palabra. Buscando las mejores opciones…';
      const delaySecs = Math.max(0, Math.min(2, settings.geminiVerifyDelay));
      const countdownSteps =
        delaySecs > 0
          ? Array.from({ length: delaySecs }, (_, idx) => delaySecs - idx)
          : [];

      const cpuDifficulty =
        mode === 'duelo_final'
          ? 'maestro'
          : mode === 'duelo_cpu'
            ? settings.cpuDifficulty
            : undefined;

      setVerifyState({
        kind: 'letras',
        status: 'countdown',
        word: '-',
        rack,
        countdown: delaySecs,
        phrase,
        waitingApi: delaySecs === 0,
        emptyReason,
      });

      const solvePromise = Promise.race([
        solveRackViaApi(rack, cpuDifficulty),
        new Promise<{ ok: false; error: string }>((resolve) =>
          window.setTimeout(
            () => resolve({ ok: false, error: 'Tiempo de espera agotado.' }),
            4500,
          ),
        ),
      ]);

      for (const sec of countdownSteps) {
        if (verifyAbortRef.current !== checkId) return;
        soundEngine.play('tick');
        setVerifyState({
          kind: 'letras',
          status: 'countdown',
          word: '-',
          rack,
          countdown: sec,
          phrase,
          waitingApi: false,
          emptyReason,
        });
        await new Promise((r) => window.setTimeout(r, 1000));
      }

      if (verifyAbortRef.current !== checkId) return;
      setVerifyState({
        kind: 'letras',
        status: 'countdown',
        word: '-',
        rack,
        countdown: 0,
        phrase,
        waitingApi: true,
        emptyReason,
      });

      const res = await solvePromise;
      if (verifyAbortRef.current !== checkId) return;

      let bestWords: RackWordMatch[] = [];
      let cpuPlay: CpuLetrasPlay | undefined;
      if (res.ok) {
        bestWords = res.bestWords;
        cpuPlay = res.cpuPlay;
      } else {
        await dictionaryEngine.ensureLoaded();
        bestWords = dictionaryEngine.findValidWordsForRack(rack, 10);
        cpuPlay = cpuDifficulty
          ? dictionaryEngine.pickCpuLetrasPlay(rack, cpuDifficulty)
          : undefined;
      }

      if (verifyAbortRef.current !== checkId) return;

      if (bestWords.length > 0) {
        setCachedRackMatches(bestWords);
      }

      soundEngine.play('error');
      setVerifyState({
        kind: 'letras',
        status: 'verdict',
        word: '-',
        rack,
        valid: false,
        reason: fromTimeout
          ? 'Se agotó el tiempo sin que formaras ninguna palabra.'
          : 'Cerraste la ronda sin formar ninguna palabra.',
        apiExtras: { bestWords, cpuPlay },
        emptyReason,
      });
    },
    [mode, settings.cpuDifficulty, settings.geminiVerifyDelay],
  );

  const handleUseLlaveSkipLevel = useCallback(async () => {
    if (
      mode !== 'la_llave' ||
      roundNum < 2 ||
      llaveStatus !== 'unlocked' ||
      (!isRoundActive && !awaitingVowels) ||
      llaveSkipBusy
    ) {
      return;
    }

    setLlaveSkipBusy(true);
    setLlaveStatus('used');
    setIsRoundActive(false);
    setIsPaused(false);
    setAwaitingVowels(false);
    soundEngine.stopRoundTrack();
    soundEngine.play('wildcard');
    setRevealOptimalSolution(true);

    if (phase === 'cifras' && targetNumber !== null) {
      const sol = solveCifras(initialNumbers, targetNumber);
      const scored = scoreCifrasDifference(sol.diff);
      setLlaveSkipBusy(false);
      commitRef.current(
        String(sol.bestValue),
        scored.points + 5,
        `Nivel saltado al instante con La Llave · ${scored.label}`,
        sol.exact,
      );
      return;
    }

    const rack =
      letrasTiles.length > 0
        ? letrasTiles.map((t) => t.letter)
        : dictionaryEngine.generateLetrasRack(4);
    if (letrasTiles.length === 0) {
      setLetrasTiles(
        rack.map((letter, idx) => ({
          id: `l_${idx}_${letter}`,
          letter,
          used: false,
        })),
      );
    }

    const apiRes = await solveRackViaApi(rack);
    let matches: RackWordMatch[] = [];
    if (apiRes.ok && apiRes.bestWords.length > 0) {
      matches = apiRes.bestWords;
    } else {
      await dictionaryEngine.ensureLoaded();
      matches = dictionaryEngine.findValidWordsForRack(rack, 15);
    }
    setCachedRackMatches(matches);
    const best = matches[0];
    setLlaveSkipBusy(false);
    commitRef.current(
      best ? best.word : '-',
      best ? best.length + 5 : 5,
      best
        ? `Nivel saltado al instante con La Llave · Mejor palabra (${best.length} letras)`
        : 'Nivel saltado al instante con La Llave',
      Boolean(best && best.length >= 8),
      { bestWords: matches },
    );
  }, [
    awaitingVowels,
    initialNumbers,
    isRoundActive,
    letrasTiles,
    llaveSkipBusy,
    llaveStatus,
    mode,
    phase,
    roundNum,
    targetNumber,
  ]);

  const handleSurrenderLlave = useCallback(() => {
    if (!isLlaveEnigmaPhase || !isRoundActive) return;
    setIsRoundActive(false);
    setIsPaused(false);
    soundEngine.stopRoundTrack();
    soundEngine.play('error');
    setLlaveStatus('locked');
    commitRoundOutcome(
      '-',
      0,
      `No lograste La Llave. La palabra secreta era: ${llaveChallenge?.word ?? '-'}`,
      false,
    );
  }, [commitRoundOutcome, isLlaveEnigmaPhase, isRoundActive, llaveChallenge]);

  const handleSubmit = useCallback(
    (fromTimeout = false) => {
      if (!isRoundActive) return;

      if (isLlaveEnigmaPhase && llaveChallenge) {
        if (fromTimeout) {
          setIsRoundActive(false);
          setIsPaused(false);
          soundEngine.finishRoundTrackNaturally();
          setLlaveStatus('locked');
          commitRoundOutcome(
            '-',
            0,
            `Tiempo agotado. La palabra secreta de La Llave era: ${llaveChallenge.word}`,
            false,
          );
          return;
        }

        const cleanGuess = normalizeWord(llaveGuess).replace(/[^A-ZÑ]/g, '');
        if (!cleanGuess) {
          soundEngine.play('error');
          setLlaveNotice(`Escribe una palabra de ${llaveChallenge.length} letras.`);
          return;
        }
        if (cleanGuess.length !== llaveChallenge.length) {
          soundEngine.play('error');
          setLlaveNotice(
            `La palabra buscada tiene exactamente ${llaveChallenge.length} letras (escribiste ${cleanGuess.length}).`,
          );
          return;
        }

        if (cleanGuess === llaveChallenge.word) {
          setIsRoundActive(false);
          setIsPaused(false);
          soundEngine.stopRoundTrack();
          soundEngine.play('exact');
          soundEngine.play('levelUp');
          setLlaveStatus('unlocked');
          setLlaveNotice(null);
          commitRoundOutcome(
            cleanGuess,
            20,
            '¡Enigma resuelto! Has ganado La Llave (1/1): úsala en los siguientes niveles para saltar uno al instante con las respuestas.',
            true,
          );
          return;
        }

        const nextAttempts = [...llaveAttempts, cleanGuess];
        setLlaveAttempts(nextAttempts);
        setLlaveGuess('');
        if (nextAttempts.length >= 3) {
          setIsRoundActive(false);
          setIsPaused(false);
          soundEngine.stopRoundTrack();
          soundEngine.play('error');
          setLlaveStatus('locked');
          commitRoundOutcome(
            cleanGuess,
            0,
            `Agotaste los 3 intentos. La palabra secreta era: ${llaveChallenge.word}`,
            false,
          );
        } else {
          soundEngine.play('error');
          setLlaveNotice(
            `No es "${cleanGuess}". Te quedan ${3 - nextAttempts.length} intentos.`,
          );
        }
        return;
      }

      if (phase === 'cifras' && !submittedCifrasTile && !fromTimeout) {
        soundEngine.play('error');
        setCifrasError(
          'Arrastra primero una ficha al cuadro «Tu respuesta final» antes de enviar.',
        );
        return;
      }

      setIsRoundActive(false);
      setIsPaused(false);
      setIsAnswerDropOver(false);
      setDraggingCifrasTileId(null);
      if (fromTimeout) {
        soundEngine.finishRoundTrackNaturally();
      } else {
        soundEngine.stopRoundTrack();
        soundEngine.play('gong');
      }

      if (phase === 'cifras' && targetNumber !== null) {
        if (submittedCifrasTile) {
          void runCifrasVerification(
            submittedCifrasTile.val,
            targetNumber,
            cifrasSteps.length,
          );
        } else {
          commitRoundOutcome(
            '-',
            0,
            'No colocaste ninguna ficha en el cuadro de respuesta.',
            false,
          );
        }
        return;
      }

      const rack = letrasTiles.map((t) => t.letter);
      if (wordDraft.length === 0) {
        void runEmptyLetrasVerification(rack, fromTimeout);
        return;
      }

      void runGeminiLetrasVerification(wordDraft, rack);
    },
    [
      isLlaveEnigmaPhase,
      llaveChallenge,
      llaveGuess,
      llaveAttempts,
      isRoundActive,
      phase,
      targetNumber,
      submittedCifrasTile,
      cifrasSteps.length,
      wordDraft,
      letrasTiles,
      commitRoundOutcome,
      runCifrasVerification,
      runEmptyLetrasVerification,
      runGeminiLetrasVerification,
    ],
  );

  useEffect(() => {
    submitRef.current = handleSubmit;
  }, [handleSubmit]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        !settings.keyboardShortcutsEnabled ||
        !isRoundActive ||
        isPaused ||
        duelCurtain
      ) {
        return;
      }
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

      if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmit(false);
        return;
      }

      if (phase === 'letras') {
        if (e.key === 'Backspace') {
          e.preventDefault();
          handleRemoveLastLetter();
          return;
        }
        if (e.key === ' ') {
          e.preventDefault();
          handleShuffleRack();
          return;
        }
        const ch = normalizeWord(e.key);
        if (/^[A-ZÑ]$/.test(ch)) {
          const typedAccented = /^[ÁÉÍÓÚáéíóú]$/.test(e.key);
          const avail =
            (typedAccented
              ? letrasTiles.find(
                  (t) => !t.used && t.letter === ch && t.id === accentedTileId,
                )
              : letrasTiles.find(
                  (t) => !t.used && t.letter === ch && t.id !== accentedTileId,
                )) ?? letrasTiles.find((t) => !t.used && t.letter === ch);
          if (avail) {
            e.preventDefault();
            handleSelectLetrasTile(avail.id);
          }
        }
      } else if (phase === 'cifras') {
        if (e.key === 'Backspace') {
          e.preventDefault();
          if (digitBuffer) setDigitBuffer('');
          else if (selectedOp) setSelectedOp(null);
          else handleUndoCifrasStep();
          return;
        }
        if (
          e.key === '+' ||
          e.key === '-' ||
          e.key === '*' ||
          e.key === '/'
        ) {
          e.preventDefault();
          handleApplyOp(e.key);
          return;
        }
        if (/^[0-9]$/.test(e.key)) {
          const nextBuf = digitBuffer + e.key;
          const avail = cifrasTiles.filter((t) => !t.used);
          const exactMatches = avail.filter((t) => String(t.val) === nextBuf);
          const prefixMatches = avail.filter((t) =>
            String(t.val).startsWith(nextBuf),
          );
          if (exactMatches.length === 1 && prefixMatches.length === 1) {
            setDigitBuffer('');
            handleSelectCifrasTile(exactMatches[0].id);
          } else if (prefixMatches.length > 0) {
            setDigitBuffer(nextBuf);
            if (exactMatches.length > 0) {
              if (
                !prefixMatches.some((t) => String(t.val).length > nextBuf.length)
              ) {
                setDigitBuffer('');
                handleSelectCifrasTile(exactMatches[0].id);
              }
            }
          } else {
            setDigitBuffer('');
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    settings.keyboardShortcutsEnabled,
    isRoundActive,
    isPaused,
    duelCurtain,
    phase,
    letrasTiles,
    cifrasTiles,
    digitBuffer,
    selectedOp,
    handleSubmit,
    handleRemoveLastLetter,
    handleShuffleRack,
    handleSelectLetrasTile,
    handleUndoCifrasStep,
    handleApplyOp,
    handleSelectCifrasTile,
    accentedTileId,
  ]);

  const currentShareCode = encodePuzzleCode(
    phase,
    targetNumber,
    initialNumbers,
    letrasTiles.map((t) => t.letter),
  );

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(currentShareCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2200);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleSaveToNotebook = () => {
    if (!outcome || !onSavePuzzle || savedPuzzleDone) return;
    soundEngine.play('win');
    setSavedPuzzleDone(true);
    onSavePuzzle({
      id: `pz_${Date.now()}`,
      phase,
      label:
        phase === 'cifras'
          ? `Objetivo ${targetNumber} (${initialNumbers.join(', ')})`
          : `Atril ${letrasTiles.map((t) => t.letter).join('')}`,
      target: phase === 'cifras' && targetNumber !== null ? targetNumber : undefined,
      numbers: phase === 'cifras' ? initialNumbers : undefined,
      letters:
        phase === 'letras' ? letrasTiles.map((t) => t.letter) : undefined,
      bestPossible:
        phase === 'cifras'
          ? String(outcome.cifrasSolution?.bestValue ?? '-')
          : (outcome.letrasMatches?.[0]?.word ?? '-'),
      shareCode: currentShareCode,
      createdAt: Date.now(),
    });
  };

  const handleCopySummary = async () => {
    if (!outcome) return;
    const text =
      phase === 'cifras'
        ? `Cifras y Letras TV · Cifras (${targetNumber})\nCódigo: ${currentShareCode}\nMi resultado: ${outcome.userAnswer} (+${outcome.userPoints} pts)\nÓptimo: ${outcome.cifrasSolution?.bestValue}`
        : `Cifras y Letras TV · Letras (${letrasTiles.map((t) => t.letter).join('')})\nCódigo: ${currentShareCode}\nMi palabra: ${outcome.userAnswer} (+${outcome.userPoints} pts)\nMejor opción: ${outcome.letrasMatches?.[0]?.word ?? '-'}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2200);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <motion.div
      variants={{
        hidden: {},
        visible: {
          transition: { staggerChildren: 0.08, delayChildren: 0.04 },
        },
        exit: {
          transition: { staggerChildren: 0.04, staggerDirection: -1 },
        },
      }}
      className={`w-full max-w-6xl mx-auto flex flex-col gap-5 ${getCountdownClimaxStageClass({
        active: isRoundActive && !duelCurtain && !isPaused && freezeSecondsLeft <= 0,
        timeLeft,
        configuredTime: effectiveTimeLimit,
        phase,
        enabled: settings.climaxFlashFinal5sEnabled,
        reducedMotion: Boolean(prefersReducedMotion || settings.reducedMotion),
      })}`}
    >
      <CountdownClimaxOverlay
        active={isRoundActive && !duelCurtain && !isPaused && freezeSecondsLeft <= 0}
        timeLeft={timeLeft}
        configuredTime={effectiveTimeLimit}
        phase={phase}
        enabled={settings.climaxFlashFinal5sEnabled}
      />
      <motion.div
        variants={{
          hidden: { opacity: 0, x: -78, scale: 0.92 },
          visible: {
            opacity: 1,
            x: 0,
            scale: 1,
            transition: { type: 'spring', stiffness: 260, damping: 20 },
          },
          exit: {
            opacity: 0,
            x: -88,
            scale: 0.9,
            transition: { duration: 0.32, ease: [0.4, 0, 0.2, 1] },
          },
        }}
        className="relative overflow-hidden broadcast-card bg-gradient-to-r from-[#101F3E] via-[#0D1932] to-[#101F3E] border border-cyan-500/35 rounded-2xl p-4 flex flex-col gap-3"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/70 to-transparent"
        />
        <span aria-hidden="true" className="pointer-events-none absolute top-2 left-2 w-2.5 h-2.5 border-t border-l border-cyan-400/50 rounded-tl-xs" />
        <span aria-hidden="true" className="pointer-events-none absolute top-2 right-2 w-2.5 h-2.5 border-t border-r border-amber-400/50 rounded-tr-xs" />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Modo de juego
              </div>
              <div className="text-sm sm:text-base font-display font-extrabold text-cyan-300 whitespace-nowrap">
                {MODE_OPTIONS.find((m) => m.id === mode)?.label ?? 'Partida TV'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-5 sm:gap-7 ml-auto">
            <div className="text-center">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Ronda
              </div>
              <motion.div
                key={`round_${roundNum}_${mode}`}
                initial={{ scale: 1.25, y: -3 }}
                animate={{ scale: 1, y: 0 }}
                transition={{ type: 'spring', stiffness: 360, damping: 18 }}
                className="text-xl font-mono font-extrabold text-cyan-300 tabular-nums"
              >
                {isMultiRoundMatch
                  ? `${roundNum} / ${totalRounds}`
                  : `#${roundNum}`}
              </motion.div>
            </div>

            <div className="text-center">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {mode === 'duelo_local' ? 'Jugador 1' : 'Puntos'}
              </div>
              <motion.div
                key={`p1_${p1Score}`}
                initial={{ scale: 1.38, y: -5 }}
                animate={{ scale: 1, y: 0 }}
                transition={{ type: 'spring', stiffness: 380, damping: 16 }}
                className="text-2xl font-mono font-extrabold text-amber-400 tabular-nums drop-shadow-[0_0_12px_rgba(251,191,36,0.3)]"
              >
                {p1Score}
              </motion.div>
            </div>

            {(mode === 'duelo_cpu' ||
              mode === 'duelo_local' ||
              mode === 'duelo_final') && (
              <div className="text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {mode === 'duelo_local'
                    ? 'Jugador 2'
                    : mode === 'duelo_final'
                      ? 'Maestro'
                      : 'Máquina'}
                </div>
                <motion.div
                  key={`p2_${p2Score}`}
                  initial={{ scale: 1.35, y: -5 }}
                  animate={{ scale: 1, y: 0 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 16 }}
                  className="text-2xl font-mono font-extrabold text-cyan-300 tabular-nums drop-shadow-[0_0_12px_rgba(34,211,238,0.3)]"
                >
                  {p2Score}
                </motion.div>
              </div>
            )}

            {mode === 'supervivencia' && (
              <div className="text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Vidas
                </div>
                <div className="flex items-center gap-1 mt-1">
                  {[0, 1, 2].map((idx) => (
                    <Heart
                      key={idx}
                      className={`w-4 h-4 ${
                        idx < survivalLives
                          ? 'text-rose-400 fill-rose-400 drop-shadow-[0_0_8px_rgba(244,63,94,0.5)]'
                          : 'text-slate-700'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {(mode === 'blitz' || mode === 'supervivencia') && (
              <div className="text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Zap className="w-3 h-3 text-amber-400" />
                  <span>Racha</span>
                </div>
                <motion.div
                  key={`streak_${blitzStreak}`}
                  initial={{ scale: 1.35 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 16 }}
                  className="text-xl font-mono font-extrabold text-emerald-400 tabular-nums"
                >
                  {blitzStreak}
                </motion.div>
              </div>
            )}

            {mode === 'bomba_tiempo' && (
              <div className="text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-300 flex items-center gap-1">
                  <Flame className="w-3 h-3 text-rose-400" />
                  <span>Reserva Bomba</span>
                </div>
                <div className="text-xl font-mono font-extrabold text-rose-300 tabular-nums">
                  {bombaTimePool}s
                </div>
              </div>
            )}

            {mode === 'ruleta_caos' && chaosModifier && (
              <div className="text-left max-w-[200px]">
                <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-300">
                  {chaosModifier.badge}
                </div>
                <div className="text-xs font-bold text-white truncate">
                  {chaosModifier.label}
                </div>
              </div>
            )}

            {freezeSecondsLeft > 0 && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/60 text-xs font-mono font-bold text-cyan-200 whitespace-nowrap">
                <Snowflake className="w-3.5 h-3.5 text-cyan-300" />
                <span>Reloj congelado {freezeSecondsLeft}s</span>
              </div>
            )}

            {doubleBetActive && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/60 text-xs font-mono font-bold text-amber-200 whitespace-nowrap">
                <Coins className="w-3.5 h-3.5 text-amber-300" />
                <span>Apuesta ×2 activa</span>
              </div>
            )}

            {mode === 'la_llave' && (
              <div className="text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  La Llave (1 máx.)
                </div>
                <div className="inline-flex items-center gap-1.5 mt-1 px-2.5 py-0.5 rounded-lg bg-slate-900/80 border border-slate-700/80 text-xs font-bold">
                  {llaveStatus === 'locked' ? (
                    <Lock className="w-3.5 h-3.5 text-slate-500" />
                  ) : (
                    <KeyRound
                      className={`w-4 h-4 ${
                        llaveStatus === 'unlocked'
                          ? 'text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.65)]'
                          : 'text-emerald-400'
                      }`}
                    />
                  )}
                  <span
                    className={
                      llaveStatus === 'unlocked'
                        ? 'text-amber-300'
                        : llaveStatus === 'used'
                          ? 'text-emerald-300'
                          : 'text-slate-400'
                    }
                  >
                    {llaveStatus === 'unlocked'
                      ? '1 / 1 Lista'
                      : llaveStatus === 'used'
                        ? 'Usada'
                        : '0 / 1'}
                  </span>
                </div>
              </div>
            )}

            {mode === 'ronda_final' && (
              <div className="text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Flame className="w-3 h-3 text-amber-400" />
                  <span>Meta</span>
                </div>
                <div className="text-lg font-mono font-extrabold text-amber-300 tabular-nums">
                  50 pts
                </div>
              </div>
            )}
          </div>
        </div>
      </motion.div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        <motion.div
          variants={{
            hidden: { opacity: 0, scale: 0.68, y: 24 },
            visible: {
              opacity: 1,
              scale: 1,
              y: 0,
              transition: { type: 'spring', stiffness: 280, damping: 18, delay: 0.08 },
            },
            exit: {
              opacity: 0,
              scale: 0.72,
              y: -26,
              transition: { duration: 0.32, ease: [0.4, 0, 0.2, 1] },
            },
          }}
          className={`md:col-span-2 relative overflow-hidden broadcast-card rounded-2xl p-6 flex flex-col items-center justify-center min-h-[178px] border ${
            phase === 'cifras' && submittedCifrasDiff === 0 && isRoundActive
              ? 'bg-gradient-to-br from-[#13294E] via-[#0B1A34] to-[#1A1A2E] border-amber-400/75 shadow-[0_0_36px_rgba(251,191,36,0.24)]'
              : 'bg-gradient-to-br from-[#112244] via-[#0C172E] to-[#081020] border-cyan-500/45'
          }`}
        >
          {/* Metallic rails & studio floor grid inside Objective */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 studio-floor-grid opacity-45"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/80 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-400/60 to-transparent"
          />

          {/* Diagonal broadcast light sheen */}
          {!prefersReducedMotion && (
            <motion.span
              aria-hidden="true"
              animate={{ x: ['-120%', '260%'] }}
              transition={{
                duration: 2.8,
                repeat: Infinity,
                repeatDelay: 3.2,
                ease: 'easeInOut',
              }}
              className="pointer-events-none absolute inset-y-0 w-24 -skew-x-20 bg-gradient-to-r from-transparent via-white/10 to-transparent"
            />
          )}

          {/* Concentric rotating orbital halo behind target */}
          {!prefersReducedMotion && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 28, repeat: Infinity, ease: 'linear' }}
                className={`w-44 h-44 rounded-full border border-dashed ${
                  phase === 'cifras'
                    ? 'border-cyan-400/20'
                    : 'border-amber-400/20'
                }`}
              />
              <motion.div
                animate={{ rotate: -360 }}
                transition={{ duration: 22, repeat: Infinity, ease: 'linear' }}
                className="absolute w-32 h-32 rounded-full border border-amber-400/15"
              />
            </div>
          )}

          {/* 4 corner stage brackets */}
          <span aria-hidden="true" className="pointer-events-none absolute top-2.5 left-2.5 w-3 h-3 border-t border-l border-cyan-400/55 rounded-tl-xs" />
          <span aria-hidden="true" className="pointer-events-none absolute top-2.5 right-2.5 w-3 h-3 border-t border-r border-amber-400/55 rounded-tr-xs" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2.5 left-2.5 w-3 h-3 border-b border-l border-amber-400/55 rounded-bl-xs" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2.5 right-2.5 w-3 h-3 border-b border-r border-cyan-400/55 rounded-br-xs" />

          <div className="relative z-10 text-xs font-mono font-bold uppercase tracking-[0.22em] text-cyan-300">
            {isLlaveEnigmaPhase
              ? 'Enigma de La Llave (API)'
              : phase === 'cifras'
                ? 'Prueba de Cifras'
                : isUltraHardLetras
                  ? 'Letras Ultra Hard · Tildes'
                  : 'Prueba de Letras'}
            {mode === 'duelo_local' && isRoundActive
              ? ` · Turno Jugador ${duelTurn}`
              : ''}
          </div>

          {isLlaveEnigmaPhase ? (
            <div className="relative z-10 flex flex-col items-center text-center mt-2">
              <span className="text-xs font-medium text-amber-300 uppercase tracking-wider">
                Solo hay 1 llave · Letra y definición desde la API
              </span>
              <div className="text-2xl sm:text-3xl font-display font-extrabold text-amber-200 mt-1.5">
                {llaveLoading
                  ? 'Solicitando palabra secreta a la API…'
                  : llaveChallenge
                    ? `Palabra de ${llaveChallenge.length} letras`
                    : 'Pulsa Comenzar Ronda para obtener La Llave'}
              </div>
            </div>
          ) : phase === 'cifras' ? (
            <div className="relative z-10 flex flex-col items-center text-center mt-2">
              <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                Objetivo a conseguir
              </span>
              <motion.div
                key={targetNumber ?? 'none'}
                initial={{ scale: 0.72, opacity: 0, y: 8 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 16 }}
                className="text-6xl sm:text-7xl font-mono font-extrabold tracking-wider bg-gradient-to-b from-amber-200 via-amber-400 to-amber-500 bg-clip-text text-transparent tabular-nums mt-1 drop-shadow-[0_6px_22px_rgba(251,191,36,0.35)]"
              >
                {targetNumber ?? '---'}
              </motion.div>
              {isRoundActive && (
                <div className="text-xs font-mono text-slate-300 mt-2 tabular-nums">
                  {submittedCifrasTile ? (
                    <>
                      En tu cuadro final:{' '}
                      <strong className="text-amber-300">
                        {submittedCifrasTile.val}
                      </strong>
                    </>
                  ) : (
                    'Arrastra una ficha al cuadro de respuesta y pulsa «Enviar respuestas»'
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="relative z-10 flex flex-col items-center text-center mt-2">
              <span
                className={`text-xs font-medium uppercase tracking-wider ${
                  isUltraHardLetras ? 'text-rose-300' : 'text-slate-400'
                }`}
              >
                {isUltraHardLetras
                  ? 'Ortografía estricta · Arrastra la tilde (1 máx.) a una vocal'
                  : 'Atril de 10 fichas'}
              </span>
              <div className="text-xl sm:text-2xl font-display font-extrabold text-cyan-100 mt-1.5 drop-shadow-[0_2px_12px_rgba(34,211,238,0.25)]">
                {awaitingVowels
                  ? 'Elige cuántas vocales quieres (3–6)'
                  : letrasTiles.length > 0
                    ? isUltraHardLetras
                      ? 'Añade la tilde correcta si tu palabra la necesita'
                      : 'Forma la palabra más larga del diccionario'
                    : 'Pulsa Comenzar Ronda para jugar'}
              </div>
            </div>
          )}
        </motion.div>

        <StudioTimer
          configuredTime={effectiveTimeLimit}
          maxTime={maxTime}
          timeLeft={timeLeft}
          phase={phase}
          isRoundActive={isRoundActive && !duelCurtain}
          isPaused={isPaused}
          freezeSecondsLeft={freezeSecondsLeft}
          extraUsed={extraTimeUsed}
          allowExtraTime={settings.allowExtraTimeWildcard}
          extraSeconds={settings.extraTimeSeconds}
          urgencyThreshold={settings.timerUrgencyThreshold}
          climaxEnabled={settings.climaxFlashFinal5sEnabled}
          onTogglePause={() => {
            soundEngine.play('tick');
            setIsPaused((p) => {
              const next = !p;
              if (next) {
                soundEngine.pauseRoundTrack();
              } else {
                soundEngine.resumeRoundTrack();
              }
              return next;
            });
          }}
          onAddExtraTime={(sec) => {
            soundEngine.play('wildcard');
            setExtraTimeUsed(true);
            const nextLeft = timeLeft + sec;
            setTimeLeft(nextLeft);
            setMaxTime((m) => Math.max(m, nextLeft));
            soundEngine.syncExtraTime(phase, nextLeft, effectiveTimeLimit);
          }}
        />
      </div>

      <motion.div
        variants={{
          hidden: { opacity: 0, y: 86, scale: 0.91 },
          visible: {
            opacity: 1,
            y: 0,
            scale: 1,
            transition: { type: 'spring', stiffness: 245, damping: 19, delay: 0.18 },
          },
          exit: {
            opacity: 0,
            y: 92,
            scale: 0.9,
            transition: { duration: 0.34, ease: [0.4, 0, 0.2, 1] },
          },
        }}
        className="relative broadcast-card bg-gradient-to-b from-[#11203F] via-[#0B162D] to-[#081021] border border-cyan-400/35 rounded-2xl p-4 sm:p-6 flex flex-col gap-5 overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-cyan-400/75 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-400/60 to-transparent"
        />
        <span aria-hidden="true" className="pointer-events-none absolute top-2.5 left-2.5 w-3 h-3 border-t border-l border-cyan-400/45 rounded-tl-xs" />
        <span aria-hidden="true" className="pointer-events-none absolute top-2.5 right-2.5 w-3 h-3 border-t border-r border-amber-400/45 rounded-tr-xs" />
        {isPaused && (
          <div className="absolute inset-0 z-20 bg-slate-950/95 backdrop-blur-md flex flex-col items-center justify-center gap-4 p-6 text-center">
            <h3 className="text-2xl font-extrabold text-cyan-300 uppercase tracking-wider">
              Partida en pausa
            </h3>
            <p className="text-sm text-slate-400 max-w-sm">
              Las fichas permanecen ocultas mientras el cronómetro está
              detenido.
            </p>
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tick');
                soundEngine.resumeRoundTrack();
                setIsPaused(false);
              }}
              className="inline-flex items-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold uppercase tracking-wide cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>Reanudar</span>
            </button>
          </div>
        )}

        {/* Fullscreen Round Verification Countdown & Manual-Continue Verdict Overlay (Cifras & Letras) */}
        {typeof document !== 'undefined' &&
          createPortal(
            <AnimatePresence>
              {verifyState && (
                <motion.div
                  key="round-verify-stage"
                  role="dialog"
                  aria-modal="true"
                  aria-label={
                    verifyState.kind === 'cifras'
                      ? 'Verificación de cifras'
                      : 'Verificación de palabra'
                  }
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                  className="fixed inset-0 z-[70] bg-[#050A14]/98 backdrop-blur-xl flex flex-col items-center justify-center p-6 sm:p-10 text-center overflow-y-auto"
                >
                  {/* Ambient Fullscreen Verdict Lighting */}
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none fixed inset-0 transition-opacity duration-500 ${
                      verifyState.status === 'verdict'
                        ? verifyState.valid
                          ? 'bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,0.22)_0%,transparent_65%)]'
                          : 'bg-[radial-gradient(ellipse_at_center,rgba(244,63,94,0.2)_0%,transparent_65%)]'
                        : 'bg-[radial-gradient(ellipse_at_top,rgba(34,211,238,0.18)_0%,transparent_58%),radial-gradient(ellipse_at_bottom,rgba(245,158,11,0.14)_0%,transparent_55%)]'
                    }`}
                  />

                  {/* Ornamental Studio Frame Brackets */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none fixed inset-4 sm:inset-7 hidden sm:block"
                  >
                    <span className="absolute top-0 left-0 w-9 h-9 border-t-2 border-l-2 border-cyan-400/45 rounded-tl-xl" />
                    <span className="absolute top-0 right-0 w-9 h-9 border-t-2 border-r-2 border-amber-400/45 rounded-tr-xl" />
                    <span className="absolute bottom-0 left-0 w-9 h-9 border-b-2 border-l-2 border-amber-400/45 rounded-bl-xl" />
                    <span className="absolute bottom-0 right-0 w-9 h-9 border-b-2 border-r-2 border-cyan-400/45 rounded-br-xl" />
                  </div>

                  <motion.div
                    initial={{ scale: 0.94, opacity: 0, y: 12 }}
                    animate={{ scale: 1, opacity: 1, y: 0 }}
                    exit={{ scale: 0.96, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 280, damping: 22 }}
                    className="relative z-10 w-full max-w-3xl flex flex-col items-center justify-center gap-7 sm:gap-8"
                  >
                    {/* Header tiles: Word letters for Letras OR Target vs Submitted value for Cifras */}
                    {verifyState.kind === 'letras' ? (
                      verifyState.emptyReason ? (
                        <div className="inline-flex items-center gap-2.5 px-5 py-3 rounded-2xl bg-rose-950/65 border border-rose-400/55 text-rose-200 font-mono font-black text-base sm:text-xl uppercase tracking-widest shadow-[0_0_24px_rgba(244,63,94,0.25)]">
                          <TimerOff className="w-5 h-5 text-rose-300 shrink-0" />
                          <span>
                            {verifyState.emptyReason === 'timeout'
                              ? 'Tiempo agotado · Sin palabra'
                              : 'Sin palabra formada'}
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
                          {verifyState.word.split('').map((ch, idx) => (
                            <motion.span
                              key={`${ch}_${idx}`}
                              initial={{ opacity: 0, y: 12, scale: 0.8 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              transition={{
                                type: 'spring',
                                stiffness: 340,
                                damping: 18,
                                delay: idx * 0.035,
                              }}
                              className={`w-12 h-14 sm:w-14 sm:h-16 rounded-2xl font-mono font-black text-2xl sm:text-3xl flex items-center justify-center border ${
                                verifyState.status === 'verdict'
                                  ? verifyState.valid
                                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 shadow-[0_0_24px_rgba(16,185,129,0.32)]'
                                    : 'bg-rose-500/20 border-rose-400 text-rose-200 shadow-[0_0_24px_rgba(244,63,94,0.28)]'
                                  : 'game-tile text-white'
                              }`}
                            >
                              {ch}
                            </motion.span>
                          ))}
                        </div>
                      )
                    ) : (
                      <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
                        <div className="flex flex-col items-center gap-1.5">
                          <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-cyan-300/90">
                            Objetivo
                          </span>
                          <motion.span
                            initial={{ opacity: 0, y: 12, scale: 0.85 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            transition={{ type: 'spring', stiffness: 320, damping: 18 }}
                            className="min-w-[96px] h-16 sm:h-18 px-5 rounded-2xl bg-slate-900/90 border border-cyan-400/55 text-cyan-200 font-mono font-black text-3xl sm:text-4xl flex items-center justify-center tabular-nums shadow-[0_0_24px_rgba(34,211,238,0.2)]"
                          >
                            {verifyState.targetNumber}
                          </motion.span>
                        </div>

                        <span className="text-xl sm:text-2xl font-mono font-black text-slate-500 mt-5">
                          vs
                        </span>

                        <div className="flex flex-col items-center gap-1.5">
                          <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-amber-300/90">
                            Tu cifra
                          </span>
                          <motion.span
                            initial={{ opacity: 0, y: 12, scale: 0.85 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            transition={{ type: 'spring', stiffness: 320, damping: 18, delay: 0.06 }}
                            className={`min-w-[96px] h-16 sm:h-18 px-5 rounded-2xl font-mono font-black text-3xl sm:text-4xl flex items-center justify-center tabular-nums border ${
                              verifyState.status === 'verdict'
                                ? verifyState.exact
                                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 shadow-[0_0_28px_rgba(16,185,129,0.38)]'
                                  : verifyState.valid
                                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-[0_0_24px_rgba(34,211,238,0.3)]'
                                    : 'bg-rose-500/20 border-rose-400 text-rose-200 shadow-[0_0_24px_rgba(244,63,94,0.28)]'
                                : 'game-tile text-white'
                            }`}
                          >
                            {verifyState.submittedValue}
                          </motion.span>
                        </div>
                      </div>
                    )}

                    {verifyState.status === 'countdown' ? (
                      <div className="flex flex-col items-center gap-6">
                        <div className="relative w-36 h-36 sm:w-44 sm:h-44 flex items-center justify-center">
                          {/* Beat-synced shockwave pulse ring on every countdown tick */}
                          {!prefersReducedMotion && !verifyState.waitingApi && (
                            <motion.div
                              key={`pulse_${verifyState.countdown}`}
                              aria-hidden="true"
                              initial={{ scale: 0.86, opacity: 0.72 }}
                              animate={{ scale: 1.32, opacity: 0 }}
                              transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                              className="pointer-events-none absolute inset-0 rounded-full border-2 border-amber-400/75"
                            />
                          )}

                          {!prefersReducedMotion && (
                            <motion.div
                              animate={{ rotate: 360 }}
                              transition={{
                                duration: 2.8,
                                repeat: Infinity,
                                ease: 'linear',
                              }}
                              className="absolute inset-0 rounded-full border-2 border-dashed border-cyan-400/60"
                            />
                          )}
                          <motion.div
                            animate={{ rotate: -360 }}
                            transition={{
                              duration: 4.2,
                              repeat: Infinity,
                              ease: 'linear',
                            }}
                            className="absolute inset-3 rounded-full border border-amber-400/50 bg-slate-950/55 shadow-[inset_0_0_28px_rgba(34,211,238,0.12)]"
                          />

                          <div className="relative w-24 h-24 sm:w-28 sm:h-28 flex items-center justify-center overflow-visible">
                            <AnimatePresence mode="popLayout" initial={false}>
                              {verifyState.waitingApi ? (
                                <motion.div
                                  key="countdown-waiting"
                                  initial={{ opacity: 0, scale: 0.8 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={{ opacity: 0, scale: 0.8 }}
                                  transition={{ duration: 0.2, ease: 'easeOut' }}
                                  className="flex items-center justify-center gap-2"
                                  aria-label="Comprobando resultado"
                                >
                                  {[0, 1, 2].map((dotIdx) => (
                                    <motion.span
                                      key={dotIdx}
                                      animate={
                                        prefersReducedMotion
                                          ? { opacity: 0.8 }
                                          : {
                                              y: [0, -8, 0],
                                              opacity: [0.4, 1, 0.4],
                                            }
                                      }
                                      transition={{
                                        duration: 0.85,
                                        repeat: Infinity,
                                        delay: dotIdx * 0.16,
                                        ease: 'easeInOut',
                                      }}
                                      className="w-3.5 h-3.5 rounded-full bg-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.65)]"
                                    />
                                  ))}
                                </motion.div>
                              ) : (
                                <motion.span
                                  key={`num_${verifyState.countdown}`}
                                  initial={
                                    prefersReducedMotion
                                      ? { opacity: 0 }
                                      : { scale: 1.48, opacity: 0, y: -14 }
                                  }
                                  animate={{
                                    scale: 1,
                                    opacity: 1,
                                    y: 0,
                                    transition: {
                                      duration: 0.24,
                                      ease: [0.22, 1, 0.36, 1],
                                    },
                                  }}
                                  exit={
                                    prefersReducedMotion
                                      ? { opacity: 0 }
                                      : {
                                          scale: 0.7,
                                          opacity: 0,
                                          y: 14,
                                          transition: {
                                            duration: 0.16,
                                            ease: 'easeIn',
                                          },
                                        }
                                  }
                                  className="font-mono font-black text-6xl sm:text-7xl leading-none text-amber-300 tabular-nums select-none drop-shadow-[0_0_26px_rgba(251,191,36,0.5)]"
                                >
                                  {verifyState.countdown}
                                </motion.span>
                              )}
                            </AnimatePresence>
                          </div>
                        </div>

                        <motion.p
                          key={verifyState.waitingApi ? 'wait-msg' : verifyState.phrase}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.22 }}
                          className="text-base sm:text-xl font-medium text-cyan-200 max-w-xl leading-relaxed"
                        >
                          {verifyState.waitingApi
                            ? 'Cerrando la deliberación del tribunal…'
                            : verifyState.phrase}
                        </motion.p>
                      </div>
                    ) : (
                      <motion.div
                        key={`verdict_${verifyState.valid ? 'ok' : 'bad'}`}
                        initial={
                          verifyState.valid
                            ? { scale: 0.45, opacity: 0 }
                            : { x: -16, scale: 0.85, opacity: 0 }
                        }
                        animate={
                          verifyState.valid
                            ? {
                                scale: 1,
                                opacity: 1,
                                transition: {
                                  type: 'spring',
                                  stiffness: 320,
                                  damping: 15,
                                },
                              }
                            : {
                                x: [0, -12, 12, -8, 8, 0],
                                scale: 1,
                                opacity: 1,
                                transition: { duration: 0.45 },
                              }
                        }
                        className="relative flex flex-col items-center gap-4 max-w-xl"
                      >
                        {verifyState.valid &&
                          settings.confettiAndSparksEnabled &&
                          settings.animationJuiceLevel !== 'sutil' &&
                          !prefersReducedMotion && (
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute -top-10 inset-x-0 flex justify-center overflow-visible"
                            >
                              {Array.from({ length: 14 }).map((_, sparkIdx) => {
                                const angle = (sparkIdx / 14) * Math.PI * 2;
                                const dist = sparkIdx % 2 === 0 ? 115 : 82;
                                return (
                                  <motion.span
                                    key={sparkIdx}
                                    initial={{ x: 0, y: 36, scale: 0, opacity: 1 }}
                                    animate={{
                                      x: Math.cos(angle) * dist,
                                      y: 36 + Math.sin(angle) * dist,
                                      scale: [0, 1.3, 0],
                                      opacity: [1, 1, 0],
                                      rotate: sparkIdx * 42,
                                    }}
                                    transition={{
                                      duration: 0.95,
                                      ease: [0.16, 1, 0.3, 1],
                                      delay: (sparkIdx % 3) * 0.04,
                                    }}
                                    className={`absolute w-2.5 h-2.5 rounded-sm ${
                                      sparkIdx % 3 === 0
                                        ? 'bg-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.9)]'
                                        : sparkIdx % 3 === 1
                                          ? 'bg-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.9)]'
                                          : 'bg-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.9)]'
                                    }`}
                                  />
                                );
                              })}
                            </div>
                          )}
                        <div
                          className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full flex items-center justify-center border-2 ${
                            verifyState.valid
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-[0_0_52px_rgba(16,185,129,0.45)]'
                              : 'bg-rose-500/20 border-rose-400 text-rose-300 shadow-[0_0_52px_rgba(244,63,94,0.4)]'
                          }`}
                        >
                          {verifyState.valid ? (
                            <CheckCircle2 className="w-12 h-12 sm:w-14 sm:h-14" />
                          ) : (
                            <XCircle className="w-12 h-12 sm:w-14 sm:h-14" />
                          )}
                        </div>

                        <div
                          className={`font-display font-black text-5xl sm:text-7xl tracking-wide uppercase ${
                            verifyState.valid
                              ? 'text-emerald-300 drop-shadow-[0_0_30px_rgba(16,185,129,0.55)]'
                              : 'text-rose-400 drop-shadow-[0_0_30px_rgba(244,63,94,0.5)]'
                          }`}
                        >
                          {verifyState.kind === 'letras'
                            ? verifyState.emptyReason === 'timeout'
                              ? '¡Tiempo agotado!'
                              : verifyState.emptyReason === 'manual'
                                ? 'Sin palabra'
                                : verifyState.apiError
                                  ? 'Error al verificar'
                                  : verifyState.valid
                                    ? '¡Correcto!'
                                    : 'Incorrecto'
                            : verifyState.exact
                              ? '¡Exacto!'
                              : verifyState.valid
                                ? '¡Aproximación!'
                                : 'Fuera de rango'}
                        </div>

                        <p className="text-base sm:text-lg text-slate-200 leading-relaxed">
                          {verifyState.reason}
                        </p>

                        {(verifyState.kind === 'cifras' || !verifyState.apiError) && (
                          <div className="text-sm sm:text-base font-mono font-bold text-amber-300 tabular-nums">
                            {verifyState.kind === 'letras'
                              ? verifyState.valid
                                ? `+${verifyState.word.length} puntos sumados`
                                : '+0 puntos'
                              : verifyState.points > 0
                                ? `+${verifyState.points} puntos sumados${
                                    verifyState.stepsCount > 0
                                      ? ` · ${verifyState.stepsCount} ${verifyState.stepsCount === 1 ? 'operación' : 'operaciones'}`
                                      : ''
                                  }`
                                : '+0 puntos'}
                          </div>
                        )}

                        {verifyState.kind === 'letras' &&
                          verifyState.emptyReason &&
                          (settings.showBestPossibleSpoiler ||
                            revealOptimalSolution) &&
                          verifyState.apiExtras?.bestWords?.[0] && (
                            <div className="px-4 py-2 rounded-xl bg-cyan-950/50 border border-cyan-500/35 text-xs sm:text-sm text-cyan-200 font-mono">
                              Mejor palabra del atril:{' '}
                              <strong className="text-amber-300">
                                {verifyState.apiExtras.bestWords[0].word}
                              </strong>{' '}
                              ({verifyState.apiExtras.bestWords[0].length} letras)
                            </div>
                          )}

                        <div className="flex flex-wrap items-center justify-center gap-3 pt-4">
                          {verifyState.kind === 'letras' && verifyState.apiError && (
                            <button
                              type="button"
                              onClick={() =>
                                void runGeminiLetrasVerification(
                                  verifyState.word,
                                  verifyState.rack,
                                )
                              }
                              className="min-h-[52px] px-7 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm sm:text-base whitespace-nowrap cursor-pointer"
                            >
                              Reintentar verificación
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (verifyState.kind === 'letras') {
                                finishLetrasVerdict(
                                  verifyState.word,
                                  verifyState.valid,
                                  verifyState.reason,
                                  verifyState.apiExtras,
                                );
                              } else {
                                finishCifrasVerdict(
                                  verifyState.submittedValue,
                                  verifyState.points,
                                  verifyState.label,
                                  verifyState.exact,
                                );
                              }
                            }}
                            className={`min-h-[52px] px-8 py-3 rounded-2xl font-extrabold text-sm sm:text-base uppercase tracking-wide whitespace-nowrap transition-colors cursor-pointer ${
                              verifyState.kind === 'letras' && verifyState.apiError
                                ? 'bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100'
                                : verifyState.valid
                                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-[0_8px_28px_rgba(16,185,129,0.35)]'
                                  : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow-[0_8px_28px_rgba(34,211,238,0.3)]'
                            }`}
                          >
                            {verifyState.kind === 'letras' && verifyState.apiError
                              ? 'Continuar sin validar (0 pts)'
                              : 'Continuar'}
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>,
            document.body,
          )}

        {typeof document !== 'undefined' &&
          tildeDrag?.active &&
          createPortal(
            <div
              aria-hidden="true"
              style={{
                left: tildeDrag.x,
                top: tildeDrag.y,
                transform: 'translate(-50%, -125%)',
              }}
              className="fixed z-[160] pointer-events-none flex flex-col items-center gap-1 select-none"
            >
              <div
                className={`w-12 h-12 rounded-xl font-mono font-black text-3xl leading-none flex items-center justify-center border-2 shadow-2xl transition-transform ${
                  tildeDrag.hoverTileId
                    ? tildeDrag.hoverValidVowel
                      ? 'bg-gradient-to-b from-amber-300 to-amber-500 border-white text-slate-950 scale-110'
                      : 'bg-rose-600 border-rose-200 text-white scale-95'
                    : 'bg-gradient-to-b from-amber-300 to-amber-500 border-amber-200 text-slate-950'
                }`}
              >
                ´
              </div>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase tracking-wider shadow-lg whitespace-nowrap ${
                  tildeDrag.hoverTileId
                    ? tildeDrag.hoverValidVowel
                      ? 'bg-emerald-950/95 border border-emerald-400 text-emerald-200'
                      : 'bg-rose-950/95 border border-rose-400 text-rose-200'
                    : 'bg-slate-950/95 border border-amber-400/60 text-amber-200'
                }`}
              >
                {tildeDrag.hoverTileId && tildeDrag.hoverBase
                  ? tildeDrag.hoverValidVowel
                    ? `${tildeDrag.hoverBase} → ${ACCENTED_VOWELS[tildeDrag.hoverBase]}`
                    : `${tildeDrag.hoverBase}: solo vocales`
                  : 'Suelta en una vocal'}
              </span>
            </div>,
            document.body,
          )}

        {duelCurtain && (
          <div className="py-10 flex flex-col items-center justify-center gap-4 text-center">
            <Users className="w-10 h-10 text-cyan-400" />
            <h3 className="text-2xl font-bold text-white">
              Turno del Jugador 2
            </h3>
            <p className="text-sm text-slate-300 max-w-md">
              La respuesta del Jugador 1 quedó registrada. Pasa el dispositivo
              al Jugador 2 para jugar la misma prueba.
            </p>
            <button
              type="button"
              onClick={handleStartDuelTurn2}
              className="inline-flex items-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold uppercase tracking-wide cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>Comenzar Turno 2</span>
            </button>
          </div>
        )}

        {matchFinished && (
          <div className="py-6 flex flex-col items-center justify-center gap-5 text-center">
            <Sparkles className="w-10 h-10 text-amber-400" />
            <h3 className="text-3xl font-extrabold text-amber-400">
              {mode === 'supervivencia'
                ? 'Fin de Supervivencia'
                : mode === 'ronda_final'
                  ? p1Score >= 50
                    ? '¡Ronda Final Superada!'
                    : 'Fin de la Ronda Final'
                  : mode === 'la_llave'
                    ? llaveStatus === 'used'
                      ? '¡Desafío de La Llave superado!'
                      : llaveStatus === 'unlocked'
                        ? '¡Completado con La Llave!'
                        : 'Desafío de La Llave terminado'
                    : '¡Fin de la partida!'}
            </h3>
            {mode === 'duelo_cpu' ||
            mode === 'duelo_local' ||
            mode === 'duelo_final' ? (
              <div className="text-lg text-slate-200 font-mono tabular-nums">
                {mode === 'duelo_local' ? 'Jugador 1' : 'Tú'}:{' '}
                <strong className="text-amber-400">{p1Score}</strong> pts ·{' '}
                {mode === 'duelo_local'
                  ? 'Jugador 2'
                  : mode === 'duelo_final'
                    ? 'Maestro'
                    : 'Máquina'}
                : <strong className="text-cyan-300">{p2Score}</strong> pts
                <div className="text-base font-sans font-bold mt-2 text-emerald-300">
                  {p1Score > p2Score
                    ? mode === 'duelo_local'
                      ? '¡Victoria del Jugador 1!'
                      : mode === 'duelo_final'
                        ? '¡Campeón del Duelo Final!'
                        : '¡Has derrotado a la máquina!'
                    : p1Score < p2Score
                      ? mode === 'duelo_local'
                        ? '¡Victoria del Jugador 2!'
                        : 'La máquina se lleva el duelo'
                      : '¡Empate técnico en el plató!'}
                </div>
              </div>
            ) : mode === 'supervivencia' ? (
              <div className="text-xl text-slate-200 font-mono tabular-nums space-y-1">
                <div>
                  Rondas superadas:{' '}
                  <strong className="text-emerald-400">
                    {survivalRoundsCleared}
                  </strong>
                </div>
                <div className="text-base text-slate-400">
                  Puntuación acumulada:{' '}
                  <strong className="text-amber-400">{p1Score} pts</strong>
                </div>
              </div>
            ) : mode === 'la_llave' ? (
              <div className="text-xl text-slate-200 font-mono tabular-nums space-y-1">
                <div>
                  Estado de La Llave:{' '}
                  <strong className="text-amber-400">
                    {llaveStatus === 'used'
                      ? 'Conseguida y usada para saltar nivel'
                      : llaveStatus === 'unlocked'
                        ? 'Conseguida (1/1)'
                        : 'No desbloqueada'}
                  </strong>
                </div>
                <div className="text-base text-slate-400">
                  Puntuación final:{' '}
                  <strong className="text-cyan-300">{p1Score} puntos</strong>
                </div>
              </div>
            ) : mode === 'ronda_final' ? (
              <div className="text-xl text-slate-200 font-mono tabular-nums space-y-1">
                <div>
                  Puntuación final (×2):{' '}
                  <strong className="text-amber-400">{p1Score} puntos</strong>
                </div>
                <div className="text-sm font-sans font-semibold text-emerald-300">
                  {p1Score >= 50
                    ? 'Superaste la meta de 50 puntos en la gran final.'
                    : 'Te faltaron puntos para alcanzar los 50 de la gran final.'}
                </div>
              </div>
            ) : mode === 'bomba_tiempo' ? (
              <div className="text-xl text-slate-200 font-mono tabular-nums space-y-1">
                <div>
                  Rondas superadas antes de explotar:{' '}
                  <strong className="text-rose-400">{Math.max(0, roundNum - 1)}</strong>
                </div>
                <div className="text-base text-slate-400">
                  Puntuación total:{' '}
                  <strong className="text-amber-400">{p1Score} puntos</strong>
                </div>
              </div>
            ) : (
              <div className="text-xl text-slate-200 font-mono tabular-nums">
                Puntuación final:{' '}
                <strong className="text-amber-400">{p1Score} puntos</strong>
              </div>
            )}

            <div className="w-full max-w-4xl pt-5 mt-1 border-t border-slate-800/90 text-left space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold uppercase tracking-widest text-cyan-300">
                  ¿Siguiente reto? · Modos recomendados
                </span>
                <span className="text-xs text-slate-400">
                  Pulsa cualquiera para jugar al instante
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {recommendedModes.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSwitchToMode(item.id)}
                      className="text-left rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 hover:border-cyan-400/60 p-4 flex flex-col justify-between gap-3 transition-colors cursor-pointer group"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-white group-hover:text-cyan-200">
                            <Icon className="w-4 h-4 text-amber-400 shrink-0" />
                            <span>{item.label}</span>
                          </span>
                          <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                            {item.tag}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
                          {item.desc}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 group-hover:text-amber-200">
                        <span>Jugar ahora</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {awaitingVowels && !duelCurtain && (
          <div className="py-4 flex flex-col items-center gap-4">
            <span className="text-sm font-bold uppercase tracking-wider text-cyan-300">
              Selecciona el número de vocales
            </span>
            <div className="flex gap-3">
              {[3, 4, 5, 6].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => handleChooseVowels(v)}
                  className="w-14 h-14 rounded-xl game-tile font-mono font-extrabold text-2xl text-white flex items-center justify-center transition-transform cursor-pointer"
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        )}

        {rouletteSpinning && (
          <div className="py-6 flex flex-col items-center justify-center gap-3 text-center rounded-2xl bg-gradient-to-br from-amber-950/50 via-slate-950/90 to-cyan-950/50 border border-amber-400/55 shadow-[0_0_32px_rgba(251,191,36,0.2)]">
            <Dices className="w-9 h-9 text-amber-300 animate-spin" />
            <div className="text-xs font-mono font-bold uppercase tracking-widest text-amber-300">
              Girando la Ruleta del Caos…
            </div>
            <div className="text-xl font-display font-extrabold text-white">
              {roulettePreviewLabel || 'Seleccionando modificador…'}
            </div>
          </div>
        )}

        {swapTileMode && isRoundActive && phase === 'letras' && (
          <div className="rounded-xl bg-cyan-950/55 border border-cyan-400/60 px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-semibold text-cyan-100">
            <span className="inline-flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-cyan-300 shrink-0" />
              <span>
                Modo Cambiar Ficha activo: pulsa cualquier ficha libre del atril para sustituir su letra al instante.
              </span>
            </span>
            <button
              type="button"
              onClick={() => setSwapTileMode(false)}
              className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 whitespace-nowrap cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        )}

        {!duelCurtain &&
          !matchFinished &&
          !awaitingVowels &&
          !verifyState &&
          !rouletteSpinning && (
          <>
            {isLlaveEnigmaPhase && (
              <div className="space-y-5">
                {llaveLoading ? (
                  <div className="py-8 flex flex-col items-center justify-center gap-3 text-center">
                    <Loader2 className="w-8 h-8 text-amber-400 animate-spin" />
                    <p className="text-sm font-semibold text-cyan-200">
                      Consultando a la API una palabra secreta para La Llave…
                    </p>
                  </div>
                ) : llaveChallenge ? (
                  <div className="bg-slate-950/75 border border-amber-500/40 rounded-2xl p-5 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-amber-300">
                        <KeyRound className="w-4 h-4" />
                        <span>Solo {llaveChallenge.length} letras · 1 única llave</span>
                      </span>
                      <span className="text-xs font-mono font-semibold text-slate-400">
                        Intentos usados: {llaveAttempts.length} / 3
                      </span>
                    </div>

                    <div className="bg-[#0B152B] border border-cyan-500/35 rounded-xl p-4 space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                        Definición breve
                      </div>
                      <p className="text-base sm:text-lg font-medium text-white leading-relaxed">
                        «{llaveChallenge.definition}»
                      </p>
                    </div>

                    <div className="flex flex-wrap justify-center gap-2">
                      {Array.from({ length: llaveChallenge.length }).map((_, idx) => {
                        const cleanDraft = normalizeWord(llaveGuess).replace(/[^A-ZÑ]/g, '');
                        const revealedChar =
                          !isRoundActive && llaveChallenge
                            ? llaveChallenge.word[idx]
                            : cleanDraft[idx] ?? '';
                        return (
                          <div
                            key={idx}
                            className={`w-11 h-12 sm:w-12 sm:h-14 rounded-xl border font-mono font-extrabold text-xl sm:text-2xl flex items-center justify-center ${
                              llaveStatus === 'unlocked'
                                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                : revealedChar
                                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                                  : 'bg-slate-900 border-slate-700 text-slate-500'
                            }`}
                          >
                            {revealedChar || '_'}
                          </div>
                        );
                      })}
                    </div>

                    {isRoundActive && (
                      <div className="flex flex-col sm:flex-row gap-2.5 max-w-xl mx-auto">
                        <input
                          type="text"
                          value={llaveGuess}
                          maxLength={llaveChallenge.length}
                          onChange={(e) => {
                            setLlaveGuess(
                              normalizeWord(e.target.value).replace(/[^A-ZÑ]/g, ''),
                            );
                            if (llaveNotice) setLlaveNotice(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSubmit(false);
                            }
                          }}
                          placeholder={`Escribe una palabra de ${llaveChallenge.length} letras`}
                          aria-label="Respuesta del enigma de La Llave"
                          className="flex-1 min-h-[48px] px-4 rounded-xl bg-slate-900 border border-slate-700 focus:border-amber-400 outline-none font-mono font-bold text-lg uppercase tracking-wider text-white"
                        />
                        <button
                          type="button"
                          onClick={handleSurrenderLlave}
                          className="min-h-[48px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-300 whitespace-nowrap cursor-pointer"
                        >
                          Revelar y seguir
                        </button>
                      </div>
                    )}

                    {llaveAttempts.length > 0 && (
                      <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-mono">
                        <span className="text-slate-400">Intentos previos:</span>
                        {llaveAttempts.map((att, idx) => (
                          <span
                            key={`${att}_${idx}`}
                            className="px-2.5 py-1 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200"
                          >
                            {att}
                          </span>
                        ))}
                      </div>
                    )}

                    {llaveNotice && (
                      <div className="text-xs font-medium text-amber-200 bg-amber-950/40 border border-amber-500/35 rounded-lg px-3 py-2 text-center">
                        {llaveNotice}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="py-6 text-center text-sm text-slate-300">
                    Pulsa <strong className="text-emerald-300">Comenzar ronda</strong> para pedir a la API el enigma de La Llave.
                  </div>
                )}
              </div>
            )}

            {!isLlaveEnigmaPhase && phase === 'cifras' && cifrasTiles.length > 0 && (
              <div className="space-y-5">
                <div className="flex flex-wrap justify-center gap-2.5 sm:gap-3">
                  {cifrasTiles.map((tile, idx) => {
                    if (tile.used || tile.id === submittedCifrasTileId)
                      return null;
                    const isSelected = selectedTileId === tile.id;
                    const isMatch =
                      digitBuffer.length > 0 &&
                      String(tile.val).startsWith(digitBuffer);
                    const isDragging = draggingCifrasTileId === tile.id;
                    return (
                      <motion.div
                        key={tile.id}
                        initial={{ opacity: 0, scale: 0.65, y: 14 }}
                        animate={{
                          opacity: isDragging ? 0.55 : 1,
                          scale: isDragging ? 0.94 : 1,
                          y: 0,
                          transition: {
                            type: 'spring',
                            stiffness: 360,
                            damping: 18,
                            delay: idx * 0.035,
                          },
                        }}
                        whileTap={{ scale: 0.92 }}
                      >
                        <button
                          type="button"
                          draggable={isRoundActive}
                          onDragStart={(e) => {
                            if (!isRoundActive) {
                              e.preventDefault();
                              return;
                            }
                            e.dataTransfer.setData('text/plain', tile.id);
                            e.dataTransfer.effectAllowed = 'move';
                            setDraggingCifrasTileId(tile.id);
                          }}
                          onDragEnd={() => {
                            setDraggingCifrasTileId(null);
                            setIsAnswerDropOver(false);
                          }}
                          disabled={!isRoundActive}
                          onClick={() => handleSelectCifrasTile(tile.id)}
                          title={
                            isRoundActive
                              ? 'Pulsa para operar o arrastra al cuadro «Tu respuesta final»'
                              : undefined
                          }
                          className={`rounded-xl font-mono font-extrabold text-white tabular-nums flex items-center justify-center transition-colors disabled:opacity-60 ${
                            isRoundActive
                              ? 'cursor-grab active:cursor-grabbing'
                              : 'cursor-default'
                          } ${
                            settings.largeTiles
                              ? 'min-w-[68px] sm:min-w-[82px] h-16 sm:h-20 px-4 text-2xl sm:text-3xl'
                              : 'min-w-[56px] sm:min-w-[68px] h-14 sm:h-16 px-3 text-xl sm:text-2xl'
                          } ${
                            isSelected
                              ? 'game-tile-selected'
                              : !tile.isOriginal
                                ? 'game-tile-result'
                                : isMatch
                                  ? 'game-tile ring-2 ring-amber-400'
                                  : 'game-tile'
                          }`}
                        >
                          {tile.val}
                        </button>
                      </motion.div>
                    );
                  })}
                </div>

                {/* Dedicated Answer Drop Zone Box for Cifras */}
                <div
                  onDragOver={(e) => {
                    if (!isRoundActive) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (!isAnswerDropOver) setIsAnswerDropOver(true);
                  }}
                  onDragLeave={() => setIsAnswerDropOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsAnswerDropOver(false);
                    setDraggingCifrasTileId(null);
                    const droppedId = e.dataTransfer.getData('text/plain');
                    if (droppedId) {
                      handleDockCifrasAnswerTile(droppedId);
                    }
                  }}
                  onClick={() => {
                    if (
                      isRoundActive &&
                      selectedTileId &&
                      selectedOp === null &&
                      selectedTileId !== submittedCifrasTileId
                    ) {
                      handleDockCifrasAnswerTile(selectedTileId);
                    }
                  }}
                  className={`relative rounded-2xl border-2 border-dashed p-4 transition-all flex flex-col sm:flex-row items-center justify-between gap-3 ${
                    isAnswerDropOver
                      ? 'border-amber-300 bg-amber-500/15 shadow-[0_0_28px_rgba(251,191,36,0.28)] scale-[1.01]'
                      : submittedCifrasTile
                        ? 'border-amber-400/70 bg-gradient-to-r from-amber-950/35 via-slate-950/75 to-cyan-950/35 shadow-[0_0_24px_rgba(251,191,36,0.14)]'
                        : 'border-cyan-500/40 bg-slate-950/70 hover:border-cyan-400/65'
                  }`}
                >
                  <div className="space-y-0.5 text-center sm:text-left">
                    <div className="text-xs font-mono font-bold uppercase tracking-wider text-amber-300">
                      Tu respuesta final
                    </div>
                    <p className="text-xs text-slate-300">
                      {submittedCifrasTile
                        ? 'Ficha fijada en el cuadro. Pulsa «Enviar respuestas» o arrastra otra ficha para cambiarla.'
                        : selectedTileId && selectedOp === null
                          ? 'Arrastra una ficha hasta aquí (o pulsa este cuadro para colocar la seleccionada).'
                          : 'Arrastra hasta este cuadro la ficha con el resultado que quieres entregar.'}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {submittedCifrasTile ? (
                      <>
                        <motion.div
                          key={submittedCifrasTile.id}
                          initial={{ scale: 0.65, rotate: -6 }}
                          animate={{ scale: 1, rotate: 0 }}
                          transition={{
                            type: 'spring',
                            stiffness: 380,
                            damping: 17,
                          }}
                          className="min-w-[78px] h-14 px-4 rounded-xl game-tile-selected font-mono font-black text-2xl text-white tabular-nums flex items-center justify-center"
                        >
                          {submittedCifrasTile.val}
                        </motion.div>
                        {isRoundActive && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleClearCifrasAnswerTile();
                            }}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-rose-300 whitespace-nowrap cursor-pointer"
                          >
                            Devolver
                          </button>
                        )}
                      </>
                    ) : (
                      <div className="min-w-[140px] h-14 px-4 rounded-xl border border-slate-700/80 bg-slate-900/60 flex items-center justify-center text-xs font-mono font-semibold text-slate-400">
                        Suelta ficha aquí
                      </div>
                    )}
                  </div>
                </div>

                <div className="border-t border-slate-800 pt-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Operaciones paso a paso
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={handleUndoCifrasStep}
                        disabled={!isRoundActive || cifrasSteps.length === 0}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-300 hover:text-cyan-200 disabled:opacity-35 min-h-[36px] px-2 cursor-pointer"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                        <span>Deshacer</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleResetCifras}
                        disabled={!isRoundActive || cifrasSteps.length === 0}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-rose-300 hover:text-rose-200 disabled:opacity-35 min-h-[36px] px-2 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reiniciar</span>
                      </button>
                    </div>
                  </div>

                  <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 min-h-[60px]">
                    <div className="font-mono font-bold text-xl text-cyan-300 tabular-nums px-1">
                      {selectedTileId
                        ? `${cifrasTiles.find((t) => t.id === selectedTileId)?.val ?? ''} ${selectedOp ? formatOpSymbol(selectedOp) : ''}`
                        : isRoundActive
                          ? 'Selecciona un número'
                          : 'Ronda finalizada'}
                    </div>
                    <div className="flex gap-2">
                      {(['+', '-', '*', '/'] as const).map((op) => (
                        <button
                          key={op}
                          type="button"
                          disabled={!isRoundActive || selectedTileId === null}
                          onClick={() => handleApplyOp(op)}
                          className={`w-12 h-12 rounded-xl font-mono font-extrabold text-xl border transition-colors cursor-pointer disabled:opacity-40 ${
                            selectedOp === op
                              ? 'bg-amber-500 text-slate-950 border-amber-300'
                              : 'bg-slate-800 hover:bg-slate-700 text-cyan-300 border-slate-700'
                          }`}
                        >
                          {formatOpSymbol(op)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {cifrasError && (
                    <div className="text-xs font-medium text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
                      {cifrasError}
                    </div>
                  )}

                  {cifrasSteps.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-sm text-slate-200 tabular-nums">
                      <AnimatePresence>
                        {cifrasSteps.map((s, idx) => (
                          <motion.div
                            key={s.id}
                            initial={{ opacity: 0, x: -12, scale: 0.95 }}
                            animate={{ opacity: 1, x: 0, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.92 }}
                            transition={{ type: 'spring', stiffness: 340, damping: 20 }}
                            className="bg-slate-950/75 border border-cyan-500/25 rounded-lg px-3 py-1.5 flex items-center gap-2"
                          >
                            <span className="text-xs text-cyan-400 font-bold">
                              {idx + 1}.
                            </span>
                            <span>{s.text}</span>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>
                  )}
                </div>
              </div>
            )}

            {!isLlaveEnigmaPhase && phase === 'letras' && letrasTiles.length > 0 && (
              <div className="relative space-y-5">
                {isUltraHardLetras && (
                  <div className="flex items-center justify-end sm:justify-between gap-2 pb-1">
                    <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-rose-200/90">
                      <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <span>
                        Modo Ultra Hard: arrastra la tilde desde la esquina a una vocal si tu palabra la lleva (máx. 1).
                      </span>
                    </div>

                    <div
                      className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 backdrop-blur-md transition-colors ${
                        accentedTileId
                          ? 'bg-amber-950/55 border-amber-400/60 shadow-[0_0_20px_rgba(251,191,36,0.2)]'
                          : 'bg-rose-950/50 border-rose-400/55 shadow-[0_0_20px_rgba(244,63,94,0.2)]'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!isRoundActive}
                        onPointerDown={(e) => {
                          if (!isRoundActive) return;
                          e.preventDefault();
                          tildeDragMovedRef.current = false;
                          soundEngine.play('tick');
                          setTildeDrag({
                            active: true,
                            x: e.clientX,
                            y: e.clientY,
                            hoverTileId: null,
                            hoverBase: null,
                            hoverValidVowel: false,
                          });
                        }}
                        onClick={() => {
                          if (!isRoundActive || tildeDragMovedRef.current) return;
                          setTildeFeedback({
                            msg: 'Arrastra la tilde (´) desde esta esquina hasta cualquier vocal.',
                            kind: 'ok',
                          });
                        }}
                        title="Arrastra esta tilde a cualquier vocal (A, E, I, O, U)"
                        className="touch-none select-none w-10 h-10 rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 font-mono font-black text-2xl leading-none flex items-center justify-center shadow-[0_4px_14px_rgba(251,191,36,0.45)] cursor-grab active:cursor-grabbing disabled:opacity-45"
                      >
                        ´
                      </button>
                      <div className="flex flex-col leading-tight pr-1">
                        <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-amber-300">
                          {accentedTileId ? 'Tilde 0/1 libre' : 'Tilde 1/1 lista'}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-200 whitespace-nowrap">
                          {accentedTileId
                            ? `En "${
                                ACCENTED_VOWELS[
                                  letrasTiles.find((t) => t.id === accentedTileId)
                                    ?.letter ?? ''
                                ] ?? ''
                              }" · Arrastra para mover`
                            : 'Arrastra a una vocal'}
                        </span>
                      </div>
                      {accentedTileId && isRoundActive && (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.play('undo');
                            setAccentedTileId(null);
                            setTildeFeedback({
                              msg: 'Tilde devuelta a la esquina (1/1 disponible).',
                              kind: 'ok',
                            });
                          }}
                          className="min-h-[30px] px-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-rose-300 whitespace-nowrap cursor-pointer"
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {tildeFeedback && isUltraHardLetras && (
                  <div
                    role="status"
                    className={`text-xs font-semibold px-3 py-1.5 rounded-lg border text-center ${
                      tildeFeedback.kind === 'ok'
                        ? 'bg-amber-950/45 border-amber-400/45 text-amber-200'
                        : 'bg-rose-950/55 border-rose-400/55 text-rose-200'
                    }`}
                  >
                    {tildeFeedback.msg}
                  </div>
                )}

                <div className="flex flex-wrap justify-center gap-2 sm:gap-2.5">
                  {letrasTiles.map((tile, idx) => {
                    const displayChar =
                      isUltraHardLetras && accentedTileId === tile.id
                        ? (ACCENTED_VOWELS[tile.letter] ?? tile.letter)
                        : tile.letter;
                    const isHoverTarget =
                      tildeDrag?.active && tildeDrag.hoverTileId === tile.id;
                    const hasTilde =
                      isUltraHardLetras && accentedTileId === tile.id;
                    return (
                      <motion.button
                        key={tile.id}
                        type="button"
                        data-letras-tile-id={tile.id}
                        data-letras-tile-base={tile.letter}
                        initial={{ opacity: 0, scale: 0.65, rotate: -8 }}
                        animate={{
                          opacity: tile.used ? 0.35 : 1,
                          scale: isHoverTarget
                            ? 1.12
                            : tile.used
                              ? 0.94
                              : 1,
                          rotate: 0,
                          transition: {
                            type: 'spring',
                            stiffness: 360,
                            damping: 18,
                            delay: idx * 0.03,
                          },
                        }}
                        whileTap={tile.used ? undefined : { scale: 0.92 }}
                        disabled={!isRoundActive || tile.used}
                        onClick={() => handleSelectLetrasTile(tile.id)}
                        className={`relative rounded-xl font-mono font-extrabold text-white flex items-center justify-center transition-colors cursor-pointer ${
                          settings.largeTiles
                            ? 'w-14 h-14 sm:w-16 sm:h-16 text-2xl sm:text-3xl'
                            : 'w-12 h-12 sm:w-14 sm:h-14 text-xl sm:text-2xl'
                        } ${
                          swapTileMode && !tile.used
                            ? 'game-tile ring-2 ring-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.45)] animate-pulse'
                            : isHoverTarget
                              ? tildeDrag?.hoverValidVowel
                                ? 'game-tile-selected ring-2 ring-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.65)]'
                                : 'bg-rose-950/90 border-2 border-rose-400 text-rose-200 ring-2 ring-rose-400/70'
                              : hasTilde
                                ? 'game-tile ring-2 ring-amber-400 text-amber-200 shadow-[0_0_20px_rgba(251,191,36,0.35)]'
                                : tile.used
                                  ? 'bg-slate-900 border border-slate-800 text-slate-600'
                                  : 'game-tile'
                        }`}
                      >
                        {displayChar}
                        {hasTilde && (
                          <span
                            aria-hidden="true"
                            className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black flex items-center justify-center shadow"
                          >
                            ´
                          </span>
                        )}
                      </motion.button>
                    );
                  })}
                </div>

                <div className="border-t border-slate-800 pt-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Tu palabra ({wordDraft.length} letras)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleShuffleRack}
                        disabled={!isRoundActive}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-35 min-h-[36px] px-2 cursor-pointer"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                        <span>Mezclar</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleRemoveLastLetter}
                        disabled={!isRoundActive || wordDraftIds.length === 0}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-300 hover:text-cyan-200 disabled:opacity-35 min-h-[36px] px-2 cursor-pointer"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                        <span>Quitar última</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleResetWord}
                        disabled={!isRoundActive || wordDraftIds.length === 0}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-rose-300 hover:text-rose-200 disabled:opacity-35 min-h-[36px] px-2 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Borrar</span>
                      </button>
                    </div>
                  </div>

                  <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 min-h-[68px] flex flex-wrap items-center justify-center gap-2">
                    {wordDraftIds.length === 0 ? (
                      <span className="text-sm text-slate-500">
                        Pulsa las fichas o escribe con tu teclado
                      </span>
                    ) : (
                      wordDraftIds.map((id, idx) => {
                        const baseLetter =
                          letrasTiles.find((t) => t.id === id)?.letter ?? '';
                        const hasTilde =
                          isUltraHardLetras && accentedTileId === id;
                        const displayLetter = hasTilde
                          ? (ACCENTED_VOWELS[baseLetter] ?? baseLetter)
                          : baseLetter;
                        const isHoverTarget =
                          tildeDrag?.active && tildeDrag.hoverTileId === id;
                        return (
                          <motion.button
                            key={`${id}_${idx}`}
                            type="button"
                            data-letras-tile-id={id}
                            data-letras-tile-base={baseLetter}
                            initial={{ opacity: 0, scale: 0.5, y: 12 }}
                            animate={{
                              opacity: 1,
                              scale: isHoverTarget ? 1.12 : 1,
                              y: 0,
                            }}
                            whileTap={{ scale: 0.9 }}
                            transition={{ type: 'spring', stiffness: 420, damping: 18 }}
                            disabled={!isRoundActive}
                            onClick={() => handleRemoveLetterAt(idx)}
                            title="Pulsa para devolver esta ficha"
                            className={`relative w-11 h-12 rounded-lg font-mono font-extrabold text-xl flex items-center justify-center transition-colors cursor-pointer ${
                              isHoverTarget
                                ? tildeDrag?.hoverValidVowel
                                  ? 'bg-amber-400/35 border-2 border-amber-300 text-amber-100 ring-2 ring-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.55)]'
                                  : 'bg-rose-900/55 border-2 border-rose-400 text-rose-200 ring-2 ring-rose-400'
                                : hasTilde
                                  ? 'bg-gradient-to-b from-amber-400/40 to-rose-500/25 border-2 border-amber-300 text-amber-100 shadow-[0_4px_16px_rgba(251,191,36,0.35)]'
                                  : 'bg-gradient-to-b from-amber-500/25 to-amber-600/15 border border-amber-400/70 text-amber-200 hover:bg-rose-500/25 hover:border-rose-400 shadow-[0_4px_12px_rgba(251,191,36,0.16)]'
                            }`}
                          >
                            {displayLetter}
                          </motion.button>
                        );
                      })
                    )}
                  </div>

                  {settings.trainingLiveCheck && wordDraft.length >= 2 && (
                    <div className="text-xs font-medium text-center text-cyan-300/80">
                      El tribunal de la API de Gemini verificará esta palabra al enviar.
                    </div>
                  )}
                </div>
              </div>
            )}

            {settings.allowPowerUpsWildcard &&
              isRoundActive &&
              !isLlaveEnigmaPhase && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-800/60">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-cyan-300">
                    Supercomodines (1 uso/partida)
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={freezeUsed || effectiveTimeLimit === 0 || isPaused}
                      onClick={handleActivateFreeze}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-cyan-950/70 hover:bg-cyan-900/70 disabled:opacity-40 disabled:pointer-events-none border border-cyan-500/45 text-xs font-bold text-cyan-200 whitespace-nowrap cursor-pointer"
                    >
                      <Snowflake className="w-3.5 h-3.5 text-cyan-300" />
                      <span>{freezeUsed ? 'Congelar usado' : 'Congelar 8s'}</span>
                    </button>
                    {phase === 'letras' && (
                      <button
                        type="button"
                        disabled={swapUsed || isPaused}
                        onClick={handleActivateSwap}
                        className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl disabled:opacity-40 disabled:pointer-events-none border text-xs font-bold whitespace-nowrap cursor-pointer ${
                          swapTileMode
                            ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                            : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                        }`}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{swapUsed ? 'Cambio usado' : 'Cambiar ficha'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={doubleBetUsed || isPaused}
                      onClick={handleActivateDoubleBet}
                      className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl disabled:opacity-40 disabled:pointer-events-none border text-xs font-bold whitespace-nowrap cursor-pointer ${
                        doubleBetActive
                          ? 'bg-amber-500 text-slate-950 border-amber-300'
                          : 'bg-amber-950/60 hover:bg-amber-900/60 border-amber-500/45 text-amber-200'
                      }`}
                    >
                      <Coins className="w-3.5 h-3.5" />
                      <span>
                        {doubleBetActive
                          ? 'Apuesta ×2 activa'
                          : doubleBetUsed
                            ? 'Apuesta usada'
                            : 'Apuesta ×2'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

            {hintText && (
              <div className="bg-amber-950/30 border border-amber-500/40 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-amber-200 font-medium flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{hintText}</span>
              </div>
            )}
          </>
        )}

        {!duelCurtain && !verifyState && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
            <button
              type="button"
              onClick={startRound}
              disabled={isRoundActive || awaitingVowels || llaveLoading || rouletteSpinning}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:pointer-events-none text-slate-950 font-extrabold text-sm uppercase tracking-wide whitespace-nowrap transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>
                {matchFinished
                  ? 'Jugar de nuevo'
                  : outcome
                    ? mode === 'supervivencia' && survivalLives <= 0
                      ? 'Ver resultado Supervivencia'
                      : mode === 'bomba_tiempo' && bombaTimePool <= 0
                        ? 'Ver resultado Bomba'
                        : isMultiRoundMatch && roundNum >= totalRounds
                          ? 'Ver resultado final'
                          : 'Siguiente ronda'
                    : 'Comenzar ronda'}
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              {mode === 'la_llave' &&
                roundNum >= 2 &&
                llaveStatus === 'unlocked' &&
                (isRoundActive || awaitingVowels) && (
                  <button
                    type="button"
                    disabled={llaveSkipBusy}
                    onClick={() => void handleUseLlaveSkipLevel()}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-extrabold text-sm whitespace-nowrap transition-colors shadow-[0_0_20px_rgba(251,191,36,0.3)] cursor-pointer"
                  >
                    {llaveSkipBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Unlock className="w-4 h-4" />
                    )}
                    <span>Usar La Llave · Saltar nivel con respuestas</span>
                  </button>
                )}

              {isRoundActive &&
                !isLlaveEnigmaPhase &&
                settings.allowHintsWildcard &&
                mode !== 'gran_experto' &&
                chaosModifier?.id !== 'no_hints' && (
                  <button
                    type="button"
                    onClick={handleHint}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-bold text-sm whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <Lightbulb className="w-4 h-4" />
                    <span>Pista ({hintLevel}/3)</span>
                  </button>
                )}

              <button
                type="button"
                onClick={() => handleSubmit(false)}
                disabled={!isRoundActive}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 disabled:pointer-events-none text-slate-950 font-extrabold text-sm uppercase tracking-wide whitespace-nowrap transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{isLlaveEnigmaPhase ? 'Probar palabra' : 'Enviar respuestas'}</span>
              </button>
            </div>
          </div>
        )}
      </motion.div>

      {outcome && (
        <motion.div
          ref={outcomeCardRef}
          initial={{ opacity: 0, y: 34, scale: 0.94 }}
          animate={{
            opacity: 1,
            y: 0,
            scale: 1,
            transition: { type: 'spring', stiffness: 290, damping: 20 },
          }}
          exit={{
            opacity: 0,
            y: 40,
            scale: 0.92,
            transition: { duration: 0.28 },
          }}
          className="relative overflow-hidden broadcast-card bg-gradient-to-br from-[#12203E] via-[#0C162C] to-[#081020] border border-amber-500/45 rounded-2xl p-5 space-y-4"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/80 to-transparent"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-bold text-amber-300 flex items-center gap-2">
              {mode === 'duelo_final' ? (
                <Trophy className="w-5 h-5 text-amber-400" />
              ) : (
                <Bot className="w-5 h-5 text-cyan-400" />
              )}
              <span>Resultado y análisis de la máquina</span>
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {onSavePuzzle && (
                <button
                  type="button"
                  onClick={handleSaveToNotebook}
                  disabled={savedPuzzleDone}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-xs font-semibold text-amber-300 whitespace-nowrap cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>
                    {savedPuzzleDone ? 'Guardada' : 'Guardar en Cuaderno'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-cyan-300 whitespace-nowrap cursor-pointer"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Código copiado</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Copiar código</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleCopySummary()}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap cursor-pointer"
              >
                {copiedSummary ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Compartir jugada</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {mode === 'duelo_local' ? 'Jugador 1' : 'Tu respuesta'}
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono font-extrabold text-2xl text-white">
                  {outcome.userAnswer}
                </span>
                <span
                  className={`font-mono font-bold text-base tabular-nums ${
                    outcome.userPoints > 0
                      ? 'text-emerald-400'
                      : 'text-slate-400'
                  }`}
                >
                  +{outcome.userPoints} pts
                </span>
              </div>
              <p className="text-xs text-slate-300">{outcome.userDetail}</p>
              {mode === 'bomba_tiempo' && lastBombaDelta && (
                <div className="text-xs font-mono font-bold text-rose-300 bg-rose-950/45 border border-rose-500/35 rounded-lg px-2.5 py-1 inline-block">
                  Reserva Bomba: {lastBombaDelta}
                </div>
              )}

              {outcome.p2Answer !== undefined && (
                <div className="pt-3 mt-3 border-t border-slate-800">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Jugador 2
                  </div>
                  <div className="flex items-baseline justify-between gap-2 mt-1">
                    <span className="font-mono font-extrabold text-xl text-cyan-300">
                      {outcome.p2Answer}
                    </span>
                    <span className="font-mono font-bold text-sm text-cyan-300 tabular-nums">
                      +{outcome.p2Points} pts
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {outcome.p2Detail}
                  </p>
                </div>
              )}

              {outcome.cpuAnswer !== undefined && (
                <div className="pt-3 mt-3 border-t border-slate-800">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Respuesta de la máquina ({settings.cpuDifficulty})
                  </div>
                  <div className="flex items-baseline justify-between gap-2 mt-1">
                    <span className="font-mono font-extrabold text-xl text-cyan-300">
                      {outcome.cpuAnswer}
                    </span>
                    <span className="font-mono font-bold text-sm text-cyan-300 tabular-nums">
                      +{outcome.cpuPoints} pts
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {outcome.cpuDetail}
                  </p>
                </div>
              )}
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2.5">
              {isLlaveEnigmaPhase ? (
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                    Enigma de La Llave ({llaveChallenge?.length ?? 0} letras)
                  </div>
                  <p className="text-sm text-slate-200">
                    <strong className="font-mono text-cyan-300 mr-1.5">
                      {llaveChallenge?.word ?? '-'}:
                    </strong>
                    <span>{llaveChallenge?.definition ?? ''}</span>
                  </p>
                </div>
              ) : !settings.showBestPossibleSpoiler && !revealOptimalSolution ? (
                <div className="h-full min-h-[120px] flex flex-col items-center justify-center text-center gap-3 py-4">
                  <p className="text-xs text-slate-400 max-w-xs">
                    La solución óptima está oculta según tus ajustes para evitar spoilers.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('reveal');
                      setRevealOptimalSolution(true);
                    }}
                    className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 text-xs font-bold cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-cyan-400" />
                    <span>Revelar solución óptima</span>
                  </button>
                </div>
              ) : (
                <>
                  {outcome.cifrasSolution && (
                    <>
                      <div className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                        {outcome.cifrasSolution.exact
                          ? `Solución exacta encontrada (${outcome.cifrasSolution.bestValue})`
                          : `Mejor aproximación posible: ${outcome.cifrasSolution.bestValue} (diferencia ${outcome.cifrasSolution.diff})`}
                      </div>
                      {outcome.cifrasSolution.steps.length > 0 ? (
                        <ol className="space-y-1 font-mono text-sm text-slate-200 tabular-nums">
                          {outcome.cifrasSolution.steps.map((s, idx) => (
                            <li key={idx} className="flex items-center gap-2">
                              <span className="text-slate-500 text-xs w-4">
                                {idx + 1}.
                              </span>
                              <span>{s.text}</span>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="text-sm text-slate-300 font-mono">
                          El objetivo figuraba directamente en las fichas iniciales.
                        </p>
                      )}
                    </>
                  )}

                  {outcome.letrasMatches && (
                    <>
                      <div className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                        Mejores palabras posibles (pulsa una para ver su raíz)
                      </div>
                      {outcome.letrasMatches.length > 0 ? (
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            {outcome.letrasMatches.slice(0, 18).map((m) => (
                              <button
                                key={m.word}
                                type="button"
                                onClick={() =>
                                  setOutcome((prev) =>
                                    prev ? { ...prev, selectedMatch: m } : prev,
                                  )
                                }
                                className={`px-2.5 py-1 rounded-lg font-mono text-xs font-bold border transition-colors cursor-pointer ${
                                  outcome.selectedMatch?.word === m.word
                                    ? 'bg-amber-500 text-slate-950 border-amber-300'
                                    : 'bg-slate-900 text-amber-200 border-slate-700 hover:border-cyan-400'
                                }`}
                              >
                                {m.word} ({m.length})
                              </button>
                            ))}
                          </div>
                          {outcome.selectedMatch && (
                            <div className="text-xs text-slate-300 bg-slate-900/90 border border-slate-800 rounded-lg px-3 py-2">
                              <strong className="font-mono text-cyan-300 mr-1.5">
                                {outcome.selectedMatch.word}:
                              </strong>
                              <span>{outcome.selectedMatch.detail}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">
                          No se detectaron palabras en este atril.
                        </p>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}
