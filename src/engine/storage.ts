import type { CpuDifficulty } from './cifras';

export type GamePhase = 'cifras' | 'letras';
export type GameMode =
  | 'partida'
  | 'duelo_cpu'
  | 'duelo_local'
  | 'duelo_final'
  | 'ronda_final'
  | 'la_llave'
  | 'supervivencia'
  | 'blitz'
  | 'gran_experto'
  | 'maraton'
  | 'cifras'
  | 'letras'
  | 'ultra_hard'
  | 'ruleta_caos'
  | 'bomba_tiempo'
  | 'cifras_extremas';

export type StudioThemeId =
  | 'tv_azul'
  | 'galaxia_oro'
  | 'esmeralda'
  | 'carmesi'
  | 'neon_cyber'
  | 'matrix_phos'
  | 'amatista_real'
  | 'eclipse_solar';

export const SECRET_STUDIO_THEMES: {
  id: StudioThemeId;
  label: string;
  desc: string;
}[] = [
  {
    id: 'neon_cyber',
    label: 'Neón Ciberpunk',
    desc: 'Magenta eléctrico, cian láser y brillo arcade nocturno',
  },
  {
    id: 'matrix_phos',
    label: 'Fósforo Matrix',
    desc: 'Terminal abisal verde fósforo CRT de alto voltaje',
  },
  {
    id: 'amatista_real',
    label: 'Amatista Real',
    desc: 'Púrpura imperial con acentos oro rosado',
  },
  {
    id: 'eclipse_solar',
    label: 'Eclipse Solar',
    desc: 'Obsidiana volcánica con corona naranja incandescente',
  },
];

export type FontThemeId =
  | 'jakarta_puro'
  | 'plato_mix'
  | 'vanguardia_syne'
  | 'gala_editorial'
  | 'clasico_tv';

export type GlassBlurLevel = 'none' | 'soft' | 'full';
export type UiFontScale = 'normal' | 'large' | 'xl';
export type CpuEfficiencyProfile = 'balanced' | 'chromebook' | 'ultra_eco';
export type SoundLengthProfile = 'compacto' | 'extenso' | 'gala';
export type StudioReverbLevel = 'seco' | 'plato' | 'auditorio';
export type AnimationJuiceLevel = 'sutil' | 'plato' | 'jugoso';
export type DevToolsCornerPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

export interface AppSettings {
  timeLimit: number;
  cifrasTimeLimit: number;
  letrasTimeLimit: number;
  soundEnabled: boolean;
  volume: number;
  tickAudioEnabled: boolean;
  ambientMusicEnabled: boolean;
  soundLengthProfile: SoundLengthProfile;
  studioReverbLevel: StudioReverbLevel;
  applauseAndCrowdEnabled: boolean;
  uiTransitionSoundsEnabled: boolean;
  hapticFeedbackEnabled: boolean;
  countdownBeepLastSeconds: number;
  roundsPerMatch: number;
  largeNumbersCount: number;
  expertTargetRange: boolean;
  trainingLiveCheck: boolean;
  cpuDifficulty: CpuDifficulty;
  speechEnabled: boolean;
  speechRate: number;
  largeTiles: boolean;
  highContrastTiles: boolean;
  showKeyboardHintsOnTiles: boolean;
  glassBlurIntensity: GlassBlurLevel;
  fontScale: UiFontScale;
  showFpsAndLatencyBadge: boolean;
  defaultVowelsCount: number;
  allowExtraTimeWildcard: boolean;
  extraTimeSeconds: number;
  allowHintsWildcard: boolean;
  allowPowerUpsWildcard: boolean;
  geminiVerifyDelay: number;
  fastVerdictTransition: boolean;
  autoSubmitOnExactCifras: boolean;
  minWordLength: number;
  ultraHardLetras: boolean;
  cifrasShowStepHistory: boolean;
  autoClearInvalidWord: boolean;
  multiplayerDefaultRounds: number;
  multiplayerSpeedBonusEnabled: boolean;
  multiplayerAutoReadySound: boolean;
  multiplayerShowRankDeltas: boolean;
  studioTheme: StudioThemeId;
  fontTheme: FontThemeId;
  showSimbolosAds: boolean;
  reducedMotion: boolean;
  animationJuiceLevel: AnimationJuiceLevel;
  tileBouncePhysics: boolean;
  confettiAndSparksEnabled: boolean;
  floatingSpotlightEffects: boolean;
  cardEntranceStagger: boolean;
  climaxFlashFinal5sEnabled: boolean;
  showIntroOnStart: boolean;
  compactHeader: boolean;
  showBestPossibleSpoiler: boolean;
  timerUrgencyThreshold: number;
  keyboardShortcutsEnabled: boolean;
  confirmBeforeExitGame: boolean;
  autoSaveNotebookExact: boolean;
  devToolsEnabled: boolean;
  devToolsCornerMode: boolean;
  devToolsCornerPosition: DevToolsCornerPosition;
  devToolsGoogleStyle: boolean;
  verboseConsoleLogging: boolean;
  bypassTimerInSoloTest: boolean;
  forceGeminiApiCheck: boolean;
  cpuEfficiencyProfile: CpuEfficiencyProfile;
  disableBackgroundVideo: boolean;
  disableHeavyShadows: boolean;
  throttleTimersAndUi: boolean;
  limitFloatingReactions: boolean;
}

export interface RoundHistoryEntry {
  id: string;
  timestamp: number;
  mode: GameMode;
  phase: GamePhase;
  targetOrRack: string;
  userAnswer: string;
  userPoints: number;
  cpuAnswer?: string;
  cpuPoints?: number;
  bestPossible: string;
  isPerfect: boolean;
}

export interface DailyRecord {
  dateKey: string;
  cifrasCompleted: boolean;
  cifrasPoints: number;
  cifrasValue: number | null;
  cifrasTarget: number;
  letrasCompleted: boolean;
  letrasPoints: number;
  letrasWord: string;
  totalPoints: number;
}

export interface SavedPuzzle {
  id: string;
  phase: GamePhase;
  label: string;
  target?: number;
  numbers?: number[];
  letters?: string[];
  bestPossible: string;
  shareCode: string;
  createdAt: number;
}

export interface ChallengeStats {
  anagramSolved: number;
  anagramBestStreak: number;
  mentalBestScore: number;
  ladderBestChain: number;
  familyBestCount: number;
  feverBestCount: number;
  enigmaSolvedCount: number;
  chainBestLength: number;
  equationBestStreak: number;
}

export interface PlayerStats {
  gamesPlayed: number;
  roundsPlayed: number;
  totalPoints: number;
  exactCifrasCount: number;
  approxCifrasCount: number;
  cifrasRounds: number;
  letrasRounds: number;
  validLetrasCount: number;
  longestWord: string;
  topWords: string[];
  wordLengthCounts: Record<number, number>;
  currentStreak: number;
  bestStreak: number;
  survivalBestRounds: number;
  bombaBestScore: number;
  dueloFinalWins: number;
  cpuWins: number;
  cpuLosses: number;
  cpuDraws: number;
  dailyRecords: Record<string, DailyRecord>;
  claimedDailyMissions: Record<string, string[]>;
  history: RoundHistoryEntry[];
  savedPuzzles: SavedPuzzle[];
  challenges: ChallengeStats;
  unlockedAchievements: string[];
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  check: (s: PlayerStats) => boolean;
}

export interface PlayerRankInfo {
  title: string;
  level: number;
  currentXp: number;
  nextLevelXp: number;
  progressPct: number;
}

const SETTINGS_KEY = 'cl_tv_settings_v4';
const PREV_SETTINGS_KEY = 'cl_tv_settings_v3';
const LEGACY_SETTINGS_KEY = 'cl_tv_settings_v2';
const STATS_KEY = 'cl_tv_stats_v2';

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_exact',
    title: 'Cálculo Exacto',
    description: 'Consigue tu primera cifra exacta en una prueba numérica.',
    check: (s) => s.exactCifrasCount >= 1,
  },
  {
    id: 'calc_master',
    title: 'Calculadora Humana',
    description: 'Logra 10 cifras exactas acumuladas.',
    check: (s) => s.exactCifrasCount >= 10,
  },
  {
    id: 'calc_legend',
    title: 'Mente Numérica',
    description: 'Alcanza 25 cifras exactas en total.',
    check: (s) => s.exactCifrasCount >= 25,
  },
  {
    id: 'word_eight',
    title: 'Léxico de Plató',
    description: 'Forma una palabra válida de 8 o más letras.',
    check: (s) => s.longestWord.length >= 8,
  },
  {
    id: 'word_ten',
    title: 'Pleno de 10 Letras',
    description: 'Usa las 10 fichas en una sola palabra válida.',
    check: (s) => s.longestWord.length >= 10,
  },
  {
    id: 'streak_five',
    title: 'En Racha',
    description: 'Encadena 5 rondas seguidas puntuando.',
    check: (s) => s.bestStreak >= 5,
  },
  {
    id: 'streak_ten',
    title: 'Imparable en Directo',
    description: 'Encadena 10 rondas seguidas puntuando.',
    check: (s) => s.bestStreak >= 10,
  },
  {
    id: 'cpu_winner',
    title: 'Vencedor del Duelo',
    description: 'Derrota a la máquina en una partida completa.',
    check: (s) => s.cpuWins >= 1,
  },
  {
    id: 'cpu_five',
    title: 'Campeón del Estudio',
    description: 'Gana 5 partidas completas contra la máquina.',
    check: (s) => s.cpuWins >= 5,
  },
  {
    id: 'century_pts',
    title: 'Centenario TV',
    description: 'Supera los 100 puntos totales acumulados.',
    check: (s) => s.totalPoints >= 100,
  },
  {
    id: 'thousand_pts',
    title: 'Leyenda del Concurso',
    description: 'Alcanza los 1.000 puntos acumulados.',
    check: (s) => s.totalPoints >= 1000,
  },
  {
    id: 'daily_player',
    title: 'Cita Diaria',
    description: 'Completa el Reto Diario de Cifras y Letras.',
    check: (s) =>
      Object.values(s.dailyRecords).some(
        (d) => d.cifrasCompleted && d.letrasCompleted,
      ),
  },
  {
    id: 'survival_ace',
    title: 'Superviviente',
    description: 'Supera al menos 5 rondas en el modo Supervivencia.',
    check: (s) => s.survivalBestRounds >= 5,
  },
  {
    id: 'anagram_hunter',
    title: 'Descifrador de Palabras',
    description: 'Resuelve 3 Palabras Ocultas de 9–10 letras en Desafíos.',
    check: (s) => s.challenges.anagramSolved >= 3,
  },
  {
    id: 'mental_sprinter',
    title: 'Relámpago Mental',
    description: 'Supera 40 puntos en Cálculo Mental Express.',
    check: (s) => s.challenges.mentalBestScore >= 40,
  },
  {
    id: 'ladder_architect',
    title: 'Maestro de Escaleras',
    description: 'Forma una cadena de 6 o más palabras en Escalera Léxica.',
    check: (s) => s.challenges.ladderBestChain >= 6,
  },
  {
    id: 'ultra_hard_ace',
    title: 'Ortografía Implacable',
    description: 'Puntúa en una ronda de Letras Ultra Hard.',
    check: (s) =>
      s.history.some((h) => h.mode === 'ultra_hard' && h.userPoints > 0),
  },
  {
    id: 'ruleta_spinner',
    title: 'Señor de la Ruleta',
    description: 'Completa 3 rondas puntuando en Ruleta del Plató.',
    check: (s) =>
      s.history.filter((h) => h.mode === 'ruleta_caos' && h.userPoints > 0).length >= 3,
  },
  {
    id: 'bomba_defuser',
    title: 'Desactivador Letal',
    description: 'Alcanza al menos 40 puntos en Cuenta Atrás Letal.',
    check: (s) => s.bombaBestScore >= 40,
  },
  {
    id: 'cifras_extremas_hero',
    title: 'Titán Numérico',
    description: 'Consigue una cifra exacta en Cifras Extremas.',
    check: (s) =>
      s.history.some((h) => h.mode === 'cifras_extremas' && h.isPerfect),
  },
  {
    id: 'fever_sprinter',
    title: 'Fiebre de Atril',
    description: 'Encuentra 8 o más palabras en una sola sesión de Fiebre de Atril.',
    check: (s) => s.challenges.feverBestCount >= 8,
  },
  {
    id: 'enigma_solver',
    title: 'Descifrador Enigma 5',
    description: 'Resuelve 3 retos en Wordle del Plató (Enigma 5).',
    check: (s) => s.challenges.enigmaSolvedCount >= 3,
  },
  {
    id: 'chain_master',
    title: 'Cadena Sin Fin',
    description: 'Encadena 6 o más palabras seguidas en Palabras Encadenadas.',
    check: (s) => s.challenges.chainBestLength >= 6,
  },
  {
    id: 'equation_genius',
    title: 'Instinto Operador',
    description: 'Logra una racha de 5 aciertos en Ecuación Oculta.',
    check: (s) => s.challenges.equationBestStreak >= 5,
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  timeLimit: 40,
  cifrasTimeLimit: 40,
  letrasTimeLimit: 30,
  soundEnabled: true,
  volume: 0.7,
  tickAudioEnabled: true,
  ambientMusicEnabled: true,
  soundLengthProfile: 'extenso',
  studioReverbLevel: 'plato',
  applauseAndCrowdEnabled: true,
  uiTransitionSoundsEnabled: true,
  hapticFeedbackEnabled: true,
  countdownBeepLastSeconds: 5,
  roundsPerMatch: 6,
  largeNumbersCount: -1,
  expertTargetRange: false,
  trainingLiveCheck: false,
  cpuDifficulty: 'concursante',
  speechEnabled: false,
  speechRate: 1.05,
  largeTiles: false,
  highContrastTiles: false,
  showKeyboardHintsOnTiles: true,
  glassBlurIntensity: 'full',
  fontScale: 'normal',
  showFpsAndLatencyBadge: false,
  defaultVowelsCount: 0,
  allowExtraTimeWildcard: true,
  extraTimeSeconds: 15,
  allowHintsWildcard: true,
  allowPowerUpsWildcard: true,
  geminiVerifyDelay: 3,
  fastVerdictTransition: false,
  autoSubmitOnExactCifras: false,
  minWordLength: 2,
  ultraHardLetras: false,
  cifrasShowStepHistory: true,
  autoClearInvalidWord: false,
  multiplayerDefaultRounds: 6,
  multiplayerSpeedBonusEnabled: true,
  multiplayerAutoReadySound: true,
  multiplayerShowRankDeltas: true,
  studioTheme: 'tv_azul',
  fontTheme: 'jakarta_puro',
  showSimbolosAds: true,
  reducedMotion: false,
  animationJuiceLevel: 'jugoso',
  tileBouncePhysics: true,
  confettiAndSparksEnabled: true,
  floatingSpotlightEffects: true,
  cardEntranceStagger: true,
  climaxFlashFinal5sEnabled: true,
  showIntroOnStart: true,
  compactHeader: false,
  showBestPossibleSpoiler: true,
  timerUrgencyThreshold: 10,
  keyboardShortcutsEnabled: true,
  confirmBeforeExitGame: false,
  autoSaveNotebookExact: false,
  devToolsEnabled: true,
  devToolsCornerMode: false,
  devToolsCornerPosition: 'bottom-right',
  devToolsGoogleStyle: false,
  verboseConsoleLogging: true,
  bypassTimerInSoloTest: false,
  forceGeminiApiCheck: false,
  cpuEfficiencyProfile: 'balanced',
  disableBackgroundVideo: false,
  disableHeavyShadows: false,
  throttleTimersAndUi: false,
  limitFloatingReactions: false,
};

export const DEFAULT_CHALLENGES: ChallengeStats = {
  anagramSolved: 0,
  anagramBestStreak: 0,
  mentalBestScore: 0,
  ladderBestChain: 0,
  familyBestCount: 0,
  feverBestCount: 0,
  enigmaSolvedCount: 0,
  chainBestLength: 0,
  equationBestStreak: 0,
};

export const DEFAULT_STATS: PlayerStats = {
  gamesPlayed: 0,
  roundsPlayed: 0,
  totalPoints: 0,
  exactCifrasCount: 0,
  approxCifrasCount: 0,
  cifrasRounds: 0,
  letrasRounds: 0,
  validLetrasCount: 0,
  longestWord: '',
  topWords: [],
  wordLengthCounts: {},
  currentStreak: 0,
  bestStreak: 0,
  survivalBestRounds: 0,
  bombaBestScore: 0,
  dueloFinalWins: 0,
  cpuWins: 0,
  cpuLosses: 0,
  cpuDraws: 0,
  dailyRecords: {},
  claimedDailyMissions: {},
  history: [],
  savedPuzzles: [],
  challenges: { ...DEFAULT_CHALLENGES },
  unlockedAchievements: [],
};

const RANK_TIERS = [
  { minXp: 0, title: 'Aspirante de Casting' },
  { minXp: 80, title: 'Concursante Debutante' },
  { minXp: 220, title: 'Especialista de Atril' },
  { minXp: 450, title: 'Calculista de Plató' },
  { minXp: 800, title: 'Finalista Semanal' },
  { minXp: 1300, title: 'Campeón del Estudio' },
  { minXp: 2000, title: 'Gran Maestro TV' },
];

export function getPlayerRank(stats: PlayerStats): PlayerRankInfo {
  const xp =
    stats.totalPoints +
    stats.exactCifrasCount * 15 +
    stats.challenges.anagramSolved * 12 +
    stats.unlockedAchievements.length * 20;

  let tierIdx = 0;
  for (let i = 0; i < RANK_TIERS.length; i++) {
    if (xp >= RANK_TIERS[i].minXp) tierIdx = i;
  }

  const currentTier = RANK_TIERS[tierIdx];
  const nextTier = RANK_TIERS[tierIdx + 1];
  if (!nextTier) {
    return {
      title: currentTier.title,
      level: tierIdx + 1,
      currentXp: xp,
      nextLevelXp: xp,
      progressPct: 100,
    };
  }

  const span = nextTier.minXp - currentTier.minXp;
  const pct = Math.max(
    0,
    Math.min(100, Math.round(((xp - currentTier.minXp) / span) * 100)),
  );

  return {
    title: currentTier.title,
    level: tierIdx + 1,
    currentXp: xp,
    nextLevelXp: nextTier.minXp,
    progressPct: pct,
  };
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const prevRaw = !raw ? localStorage.getItem(PREV_SETTINGS_KEY) : null;
    const legacyRaw =
      !raw && !prevRaw ? localStorage.getItem(LEGACY_SETTINGS_KEY) : null;
    const sourceRaw = raw ?? prevRaw ?? legacyRaw;
    if (!sourceRaw) return { ...DEFAULT_SETTINGS, soundEnabled: true };
    const parsed = JSON.parse(sourceRaw) as Partial<AppSettings>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_SETTINGS, soundEnabled: true };
    }
    const rawVol =
      typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
        ? parsed.volume
        : DEFAULT_SETTINGS.volume;
    const migrated: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      soundEnabled: true,
      volume: Math.max(0.2, Math.min(1, rawVol)),
      minWordLength:
        typeof parsed.minWordLength === 'number' && Number.isFinite(parsed.minWordLength)
          ? Math.max(2, Math.min(5, Math.round(parsed.minWordLength)))
          : DEFAULT_SETTINGS.minWordLength,
      countdownBeepLastSeconds:
        typeof parsed.countdownBeepLastSeconds === 'number' &&
        Number.isFinite(parsed.countdownBeepLastSeconds)
          ? Math.max(0, Math.min(15, Math.round(parsed.countdownBeepLastSeconds)))
          : DEFAULT_SETTINGS.countdownBeepLastSeconds,
      multiplayerDefaultRounds:
        typeof parsed.multiplayerDefaultRounds === 'number' &&
        Number.isFinite(parsed.multiplayerDefaultRounds)
          ? Math.max(2, Math.min(16, Math.round(parsed.multiplayerDefaultRounds)))
          : DEFAULT_SETTINGS.multiplayerDefaultRounds,
    };
    if (!raw && (prevRaw || legacyRaw)) {
      const hasCustomLegacyLimit =
        typeof parsed.timeLimit === 'number' &&
        parsed.timeLimit !== 30 &&
        parsed.timeLimit !== 45;
      migrated.cifrasTimeLimit =
        typeof parsed.cifrasTimeLimit === 'number'
          ? parsed.cifrasTimeLimit
          : hasCustomLegacyLimit
            ? parsed.timeLimit!
            : 40;
      migrated.letrasTimeLimit =
        typeof parsed.letrasTimeLimit === 'number'
          ? parsed.letrasTimeLimit
          : hasCustomLegacyLimit
            ? parsed.timeLimit!
            : 30;
      migrated.timeLimit = migrated.cifrasTimeLimit;
      if (migrated.timerUrgencyThreshold === 5) {
        migrated.timerUrgencyThreshold = 10;
      }
    }
    return migrated;
  } catch {
    return { ...DEFAULT_SETTINGS, soundEnabled: true };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    const normalized: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...settings,
      soundEnabled: true,
      volume: Math.max(0.2, Math.min(1, settings.volume || DEFAULT_SETTINGS.volume)),
      minWordLength: Math.max(2, Math.min(5, Math.round(settings.minWordLength || 2))),
      countdownBeepLastSeconds: Math.max(
        0,
        Math.min(15, Math.round(settings.countdownBeepLastSeconds ?? 5)),
      ),
      multiplayerDefaultRounds: Math.max(
        2,
        Math.min(16, Math.round(settings.multiplayerDefaultRounds || 6)),
      ),
    };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStats(): PlayerStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return { ...DEFAULT_STATS, challenges: { ...DEFAULT_CHALLENGES } };
    const parsed = JSON.parse(raw) as Partial<PlayerStats>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_STATS, challenges: { ...DEFAULT_CHALLENGES } };
    }
    return {
      ...DEFAULT_STATS,
      ...parsed,
      topWords: Array.isArray(parsed.topWords) ? parsed.topWords : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      savedPuzzles: Array.isArray(parsed.savedPuzzles)
        ? parsed.savedPuzzles
        : [],
      wordLengthCounts:
        parsed.wordLengthCounts && typeof parsed.wordLengthCounts === 'object'
          ? parsed.wordLengthCounts
          : {},
      challenges: {
        ...DEFAULT_CHALLENGES,
        ...(parsed.challenges ?? {}),
      },
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
        ? parsed.unlockedAchievements
        : [],
      dailyRecords:
        parsed.dailyRecords && typeof parsed.dailyRecords === 'object'
          ? parsed.dailyRecords
          : {},
      claimedDailyMissions:
        parsed.claimedDailyMissions &&
        typeof parsed.claimedDailyMissions === 'object'
          ? parsed.claimedDailyMissions
          : {},
    };
  } catch {
    return { ...DEFAULT_STATS, challenges: { ...DEFAULT_CHALLENGES } };
  }
}

export function saveStats(stats: PlayerStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}

export function evaluateAchievements(stats: PlayerStats): {
  updated: PlayerStats;
  newlyUnlocked: AchievementDef[];
} {
  const existing = new Set(stats.unlockedAchievements);
  const newlyUnlocked: AchievementDef[] = [];
  for (const ach of ACHIEVEMENTS) {
    if (!existing.has(ach.id) && ach.check(stats)) {
      existing.add(ach.id);
      newlyUnlocked.push(ach);
    }
  }
  return {
    updated: {
      ...stats,
      unlockedAchievements: Array.from(existing),
    },
    newlyUnlocked,
  };
}

export function recordRoundInStats(
  prev: PlayerStats,
  entry: RoundHistoryEntry,
): { stats: PlayerStats; newlyUnlocked: AchievementDef[] } {
  const currentStreak = entry.userPoints > 0 ? prev.currentStreak + 1 : 0;
  const bestStreak = Math.max(prev.bestStreak, currentStreak);
  let longestWord = prev.longestWord;
  let topWords = [...prev.topWords];
  const wordLengthCounts = { ...prev.wordLengthCounts };

  if (
    entry.phase === 'letras' &&
    entry.userPoints > 0 &&
    entry.userAnswer !== '-'
  ) {
    const wLen = entry.userAnswer.length;
    wordLengthCounts[wLen] = (wordLengthCounts[wLen] ?? 0) + 1;
    if (wLen > longestWord.length) {
      longestWord = entry.userAnswer;
    }
    if (!topWords.includes(entry.userAnswer)) {
      topWords.push(entry.userAnswer);
      topWords.sort(
        (a, b) => b.length - a.length || a.localeCompare(b, 'es'),
      );
      topWords = topWords.slice(0, 14);
    }
  }

  const isExactCifras = entry.phase === 'cifras' && entry.isPerfect;
  const isApproxCifras =
    entry.phase === 'cifras' && !entry.isPerfect && entry.userPoints > 0;

  const { updated, newlyUnlocked } = evaluateAchievements({
    ...prev,
    roundsPlayed: prev.roundsPlayed + 1,
    totalPoints: prev.totalPoints + entry.userPoints,
    cifrasRounds: prev.cifrasRounds + (entry.phase === 'cifras' ? 1 : 0),
    letrasRounds: prev.letrasRounds + (entry.phase === 'letras' ? 1 : 0),
    exactCifrasCount: prev.exactCifrasCount + (isExactCifras ? 1 : 0),
    approxCifrasCount: prev.approxCifrasCount + (isApproxCifras ? 1 : 0),
    validLetrasCount:
      prev.validLetrasCount +
      (entry.phase === 'letras' && entry.userPoints > 0 ? 1 : 0),
    longestWord,
    topWords,
    wordLengthCounts,
    currentStreak,
    bestStreak,
    history: [entry, ...prev.history].slice(0, 60),
  });

  saveStats(updated);
  return { stats: updated, newlyUnlocked };
}

export function savePuzzleInStats(
  prev: PlayerStats,
  puzzle: SavedPuzzle,
): PlayerStats {
  if (prev.savedPuzzles.some((p) => p.shareCode === puzzle.shareCode)) {
    return prev;
  }
  const updated: PlayerStats = {
    ...prev,
    savedPuzzles: [puzzle, ...prev.savedPuzzles].slice(0, 30),
  };
  saveStats(updated);
  return updated;
}

export function deleteSavedPuzzleInStats(
  prev: PlayerStats,
  puzzleId: string,
): PlayerStats {
  const updated: PlayerStats = {
    ...prev,
    savedPuzzles: prev.savedPuzzles.filter((p) => p.id !== puzzleId),
  };
  saveStats(updated);
  return updated;
}

export function updateChallengeStats(
  prev: PlayerStats,
  updater: (curr: ChallengeStats) => Partial<ChallengeStats>,
  bonusPoints = 0,
): { stats: PlayerStats; newlyUnlocked: AchievementDef[] } {
  const mergedChallenges: ChallengeStats = {
    ...prev.challenges,
    ...updater(prev.challenges),
  };
  const { updated, newlyUnlocked } = evaluateAchievements({
    ...prev,
    totalPoints: prev.totalPoints + bonusPoints,
    challenges: mergedChallenges,
  });
  saveStats(updated);
  return { stats: updated, newlyUnlocked };
}

export function getTodayDateKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function saveDailyRecord(
  prev: PlayerStats,
  record: DailyRecord,
): { stats: PlayerStats; newlyUnlocked: AchievementDef[] } {
  const { updated, newlyUnlocked } = evaluateAchievements({
    ...prev,
    dailyRecords: {
      ...prev.dailyRecords,
      [record.dateKey]: record,
    },
  });
  saveStats(updated);
  return { stats: updated, newlyUnlocked };
}

export interface DailyStudioMission {
  id: string;
  title: string;
  description: string;
  progress: number;
  target: number;
  rewardPoints: number;
  completed: boolean;
  claimed: boolean;
}

export function getDailyStudioMissions(stats: PlayerStats): DailyStudioMission[] {
  const todayKey = getTodayDateKey();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const dayStartMs = startOfDay.getTime();
  const todayRounds = stats.history.filter((h) => h.timestamp >= dayStartMs);
  const claimedIds = stats.claimedDailyMissions[todayKey] ?? [];

  const scoredRoundsToday = todayRounds.filter((h) => h.userPoints > 0).length;
  const exactToday = todayRounds.filter(
    (h) => h.phase === 'cifras' && h.isPerfect,
  ).length;
  const longWordsToday = todayRounds.filter(
    (h) => h.phase === 'letras' && h.userPoints >= 6,
  ).length;
  const dailyDoneToday = stats.dailyRecords[todayKey];
  const dailyDualDone =
    dailyDoneToday?.cifrasCompleted && dailyDoneToday?.letrasCompleted ? 1 : 0;

  return [
    {
      id: 'm_rounds_3',
      title: 'Calentamiento en Plató',
      description: 'Puntúa en 3 rondas distintas hoy.',
      progress: Math.min(3, scoredRoundsToday),
      target: 3,
      rewardPoints: 15,
      completed: scoredRoundsToday >= 3,
      claimed: claimedIds.includes('m_rounds_3'),
    },
    {
      id: 'm_exact_1',
      title: 'Diana Numérica',
      description: 'Logra al menos 1 Cifra Exacta hoy.',
      progress: Math.min(1, exactToday),
      target: 1,
      rewardPoints: 20,
      completed: exactToday >= 1,
      claimed: claimedIds.includes('m_exact_1'),
    },
    {
      id: 'm_word_6',
      title: 'Vocabulario de 6+ Letras',
      description: 'Forma una palabra válida de 6 o más letras hoy.',
      progress: Math.min(1, longWordsToday),
      target: 1,
      rewardPoints: 18,
      completed: longWordsToday >= 1,
      claimed: claimedIds.includes('m_word_6'),
    },
    {
      id: 'm_daily_both',
      title: 'Reto Diario Completo',
      description: 'Completa las dos pruebas del Reto Diario de hoy.',
      progress: dailyDualDone,
      target: 1,
      rewardPoints: 25,
      completed: dailyDualDone >= 1,
      claimed: claimedIds.includes('m_daily_both'),
    },
  ];
}

export function claimDailyStudioMission(
  prev: PlayerStats,
  missionId: string,
): { stats: PlayerStats; newlyUnlocked: AchievementDef[]; reward: number } {
  const todayKey = getTodayDateKey();
  const missions = getDailyStudioMissions(prev);
  const targetMission = missions.find((m) => m.id === missionId);
  if (!targetMission || !targetMission.completed || targetMission.claimed) {
    return { stats: prev, newlyUnlocked: [], reward: 0 };
  }
  const prevClaimed = prev.claimedDailyMissions[todayKey] ?? [];
  const { updated, newlyUnlocked } = evaluateAchievements({
    ...prev,
    totalPoints: prev.totalPoints + targetMission.rewardPoints,
    claimedDailyMissions: {
      ...prev.claimedDailyMissions,
      [todayKey]: [...prevClaimed, missionId],
    },
  });
  saveStats(updated);
  return { stats: updated, newlyUnlocked, reward: targetMission.rewardPoints };
}

export function exportHistoryCsv(stats: PlayerStats): void {
  const header = [
    'Fecha',
    'Modo',
    'Prueba',
    'Objetivo/Atril',
    'TuRespuesta',
    'Puntos',
    'Optimo',
    'Perfecto',
  ].join(',');
  const rows = stats.history.map((h) =>
    [
      new Date(h.timestamp).toISOString(),
      h.mode,
      h.phase,
      `"${h.targetOrRack.replace(/"/g, '""')}"`,
      `"${h.userAnswer.replace(/"/g, '""')}"`,
      h.userPoints,
      `"${h.bestPossible.replace(/"/g, '""')}"`,
      h.isPerfect ? 'SI' : 'NO',
    ].join(','),
  );
  const csv = [header, ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cifras-y-letras-historial-${getTodayDateKey()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function resetPlayerStats(): PlayerStats {
  const fresh: PlayerStats = {
    ...DEFAULT_STATS,
    challenges: { ...DEFAULT_CHALLENGES },
  };
  saveStats(fresh);
  return fresh;
}

export function normalizeImportedStats(raw: unknown): PlayerStats | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<PlayerStats>;
  if (
    typeof candidate.roundsPlayed !== 'number' &&
    typeof candidate.totalPoints !== 'number'
  ) {
    return null;
  }
  const merged: PlayerStats = {
    ...DEFAULT_STATS,
    ...candidate,
    topWords: Array.isArray(candidate.topWords) ? candidate.topWords : [],
    history: Array.isArray(candidate.history) ? candidate.history : [],
    savedPuzzles: Array.isArray(candidate.savedPuzzles)
      ? candidate.savedPuzzles
      : [],
    wordLengthCounts:
      candidate.wordLengthCounts &&
      typeof candidate.wordLengthCounts === 'object'
        ? candidate.wordLengthCounts
        : {},
    challenges: {
      ...DEFAULT_CHALLENGES,
      ...(candidate.challenges ?? {}),
    },
    unlockedAchievements: Array.isArray(candidate.unlockedAchievements)
      ? candidate.unlockedAchievements
      : [],
    dailyRecords:
      candidate.dailyRecords && typeof candidate.dailyRecords === 'object'
        ? candidate.dailyRecords
        : {},
    claimedDailyMissions:
      candidate.claimedDailyMissions &&
      typeof candidate.claimedDailyMissions === 'object'
        ? candidate.claimedDailyMissions
        : {},
  };
  saveStats(merged);
  return merged;
}
