import type { AvatarColor } from '../contexts/AuthContext';
import {
  type AppSettings,
  type DailyRecord,
  DEFAULT_CHALLENGES,
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  evaluateAchievements,
  type FontThemeId,
  type PlayerStats,
  type RoundHistoryEntry,
  type SavedPuzzle,
  type StudioThemeId,
} from './storage';

const VALID_AVATAR_COLORS = new Set<AvatarColor>([
  'cyan',
  'amber',
  'emerald',
  'rose',
  'violet',
]);

const VALID_STUDIO_THEMES = new Set<StudioThemeId>([
  'tv_azul',
  'galaxia_oro',
  'esmeralda',
  'carmesi',
  'neon_cyber',
  'matrix_phos',
  'amatista_real',
  'eclipse_solar',
]);

const VALID_FONT_THEMES = new Set<FontThemeId>([
  'jakarta_puro',
  'plato_mix',
  'vanguardia_syne',
  'gala_editorial',
  'clasico_tv',
]);

function toNonNegInt(val: unknown, fallback = 0): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(0, Math.round(num));
}

export function sanitizeAvatarColor(val: unknown): AvatarColor {
  return typeof val === 'string' && VALID_AVATAR_COLORS.has(val as AvatarColor)
    ? (val as AvatarColor)
    : 'cyan';
}

export function sanitizeStudioTheme(val: unknown): StudioThemeId {
  return typeof val === 'string' && VALID_STUDIO_THEMES.has(val as StudioThemeId)
    ? (val as StudioThemeId)
    : DEFAULT_SETTINGS.studioTheme;
}

export function sanitizeFontTheme(val: unknown): FontThemeId {
  return typeof val === 'string' && VALID_FONT_THEMES.has(val as FontThemeId)
    ? (val as FontThemeId)
    : DEFAULT_SETTINGS.fontTheme;
}

export function sanitizeSettingsForFirestore(
  settings: AppSettings,
): Record<string, boolean | number | string> {
  const out: Record<string, boolean | number | string> = {};
  const keys = Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[];
  for (const key of keys) {
    const val = settings[key];
    if (typeof val === 'boolean' || typeof val === 'string') {
      out[key] = val;
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      out[key] = val;
    } else {
      const defVal = DEFAULT_SETTINGS[key];
      if (
        typeof defVal === 'boolean' ||
        typeof defVal === 'number' ||
        typeof defVal === 'string'
      ) {
        out[key] = defVal;
      }
    }
  }
  out.soundEnabled = true;
  return out;
}

export function mergeCloudPreferencesIntoSettings(
  localSettings: AppSettings,
  cloudPrefs: {
    studioTheme?: unknown;
    fontTheme?: unknown;
    settings?: Record<string, unknown>;
  } | null,
): AppSettings {
  if (!cloudPrefs) return localSettings;
  const raw = cloudPrefs.settings ?? {};
  const merged: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...localSettings,
  };

  const keys = Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[];
  for (const key of keys) {
    if (!(key in raw)) continue;
    const candidate = raw[key];
    const expectedType = typeof DEFAULT_SETTINGS[key];
    if (typeof candidate === expectedType) {
      if (expectedType === 'number' && !Number.isFinite(candidate as number)) {
        continue;
      }
      (merged as unknown as Record<string, unknown>)[key] = candidate;
    }
  }

  merged.studioTheme = sanitizeStudioTheme(
    cloudPrefs.studioTheme ?? merged.studioTheme,
  );
  merged.fontTheme = sanitizeFontTheme(cloudPrefs.fontTheme ?? merged.fontTheme);
  merged.soundEnabled = true;
  merged.volume = Math.max(0.2, Math.min(1, merged.volume || DEFAULT_SETTINGS.volume));
  merged.minWordLength = Math.max(
    2,
    Math.min(5, Math.round(merged.minWordLength || 2)),
  );
  merged.countdownBeepLastSeconds = Math.max(
    0,
    Math.min(15, Math.round(merged.countdownBeepLastSeconds ?? 5)),
  );
  merged.multiplayerDefaultRounds = Math.max(
    2,
    Math.min(16, Math.round(merged.multiplayerDefaultRounds || 6)),
  );
  return merged;
}

function cleanRoundHistoryEntry(entry: RoundHistoryEntry): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {
    id: String(entry.id || `r_${Date.now()}`).slice(0, 64),
    timestamp: toNonNegInt(entry.timestamp, Date.now()),
    mode: String(entry.mode || 'partida').slice(0, 32),
    phase: entry.phase === 'letras' ? 'letras' : 'cifras',
    targetOrRack: String(entry.targetOrRack || '').slice(0, 64),
    userAnswer: String(entry.userAnswer || '').slice(0, 80),
    userPoints: toNonNegInt(entry.userPoints),
    bestPossible: String(entry.bestPossible || '').slice(0, 140),
    isPerfect: Boolean(entry.isPerfect),
  };
  if (typeof entry.cpuAnswer === 'string' && entry.cpuAnswer.length > 0) {
    cleaned.cpuAnswer = entry.cpuAnswer.slice(0, 80);
  }
  if (typeof entry.cpuPoints === 'number' && Number.isFinite(entry.cpuPoints)) {
    cleaned.cpuPoints = toNonNegInt(entry.cpuPoints);
  }
  return cleaned;
}

function cleanSavedPuzzle(puzzle: SavedPuzzle): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {
    id: String(puzzle.id || `pz_${Date.now()}`).slice(0, 64),
    phase: puzzle.phase === 'letras' ? 'letras' : 'cifras',
    label: String(puzzle.label || 'Reto guardado').slice(0, 80),
    bestPossible: String(puzzle.bestPossible || '').slice(0, 140),
    shareCode: String(puzzle.shareCode || '').slice(0, 80),
    createdAt: toNonNegInt(puzzle.createdAt, Date.now()),
  };
  if (typeof puzzle.target === 'number' && Number.isFinite(puzzle.target)) {
    cleaned.target = toNonNegInt(puzzle.target);
  }
  if (Array.isArray(puzzle.numbers)) {
    cleaned.numbers = puzzle.numbers
      .slice(0, 8)
      .map((n) => toNonNegInt(n));
  }
  if (Array.isArray(puzzle.letters)) {
    cleaned.letters = puzzle.letters
      .slice(0, 12)
      .map((l) => String(l).slice(0, 4));
  }
  return cleaned;
}

function cleanDailyRecord(key: string, rec: DailyRecord): Record<string, unknown> {
  return {
    dateKey: String(rec.dateKey || key).slice(0, 16),
    cifrasCompleted: Boolean(rec.cifrasCompleted),
    cifrasPoints: toNonNegInt(rec.cifrasPoints),
    cifrasValue:
      typeof rec.cifrasValue === 'number' && Number.isFinite(rec.cifrasValue)
        ? toNonNegInt(rec.cifrasValue)
        : null,
    cifrasTarget: toNonNegInt(rec.cifrasTarget),
    letrasCompleted: Boolean(rec.letrasCompleted),
    letrasPoints: toNonNegInt(rec.letrasPoints),
    letrasWord: String(rec.letrasWord || '').slice(0, 24),
    totalPoints: toNonNegInt(rec.totalPoints),
  };
}

export function sanitizeRecordsForFirestore(
  stats: PlayerStats,
  uid: string,
): Record<string, unknown> {
  const wordLengthCounts: Record<string, number> = {};
  Object.entries(stats.wordLengthCounts ?? {})
    .slice(0, 20)
    .forEach(([k, v]) => {
      const cleanKey = String(k).replace(/[^0-9]/g, '').slice(0, 4);
      if (cleanKey) {
        wordLengthCounts[cleanKey] = toNonNegInt(v);
      }
    });

  const dailyRecords: Record<string, unknown> = {};
  Object.keys(stats.dailyRecords ?? {})
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 60)
    .forEach((k) => {
      const rec = stats.dailyRecords[k];
      if (rec && typeof rec === 'object') {
        dailyRecords[k.slice(0, 16)] = cleanDailyRecord(k, rec);
      }
    });

  const claimedDailyMissions: Record<string, string[]> = {};
  Object.keys(stats.claimedDailyMissions ?? {})
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 60)
    .forEach((k) => {
      const list = stats.claimedDailyMissions[k];
      if (Array.isArray(list)) {
        claimedDailyMissions[k.slice(0, 16)] = list
          .slice(0, 12)
          .map((m) => String(m).slice(0, 40));
      }
    });

  const challenges: Record<string, number> = {
    anagramSolved: toNonNegInt(stats.challenges?.anagramSolved),
    anagramBestStreak: toNonNegInt(stats.challenges?.anagramBestStreak),
    mentalBestScore: toNonNegInt(stats.challenges?.mentalBestScore),
    ladderBestChain: toNonNegInt(stats.challenges?.ladderBestChain),
    familyBestCount: toNonNegInt(stats.challenges?.familyBestCount),
    feverBestCount: toNonNegInt(stats.challenges?.feverBestCount),
    enigmaSolvedCount: toNonNegInt(stats.challenges?.enigmaSolvedCount),
    chainBestLength: toNonNegInt(stats.challenges?.chainBestLength),
    equationBestStreak: toNonNegInt(stats.challenges?.equationBestStreak),
  };

  return {
    uid,
    gamesPlayed: toNonNegInt(stats.gamesPlayed),
    roundsPlayed: toNonNegInt(stats.roundsPlayed),
    totalPoints: toNonNegInt(stats.totalPoints),
    exactCifrasCount: toNonNegInt(stats.exactCifrasCount),
    approxCifrasCount: toNonNegInt(stats.approxCifrasCount),
    cifrasRounds: toNonNegInt(stats.cifrasRounds),
    letrasRounds: toNonNegInt(stats.letrasRounds),
    validLetrasCount: toNonNegInt(stats.validLetrasCount),
    longestWord: String(stats.longestWord || '').slice(0, 24),
    topWords: (stats.topWords ?? [])
      .filter((w): w is string => typeof w === 'string' && w.length > 0)
      .slice(0, 14)
      .map((w) => w.slice(0, 24)),
    wordLengthCounts,
    currentStreak: toNonNegInt(stats.currentStreak),
    bestStreak: toNonNegInt(stats.bestStreak),
    survivalBestRounds: toNonNegInt(stats.survivalBestRounds),
    bombaBestScore: toNonNegInt(stats.bombaBestScore),
    dueloFinalWins: toNonNegInt(stats.dueloFinalWins),
    cpuWins: toNonNegInt(stats.cpuWins),
    cpuLosses: toNonNegInt(stats.cpuLosses),
    cpuDraws: toNonNegInt(stats.cpuDraws),
    dailyRecords,
    claimedDailyMissions,
    history: (stats.history ?? []).slice(0, 30).map(cleanRoundHistoryEntry),
    savedPuzzles: (stats.savedPuzzles ?? []).slice(0, 30).map(cleanSavedPuzzle),
    challenges,
    unlockedAchievements: (stats.unlockedAchievements ?? [])
      .filter((a): a is string => typeof a === 'string' && a.length > 0)
      .slice(0, 40)
      .map((a) => a.slice(0, 64)),
  };
}

export function mergeCloudAndLocalStats(
  local: PlayerStats,
  cloudRaw: Record<string, unknown> | null,
): PlayerStats {
  if (!cloudRaw) return local;
  const cloud = cloudRaw as Partial<PlayerStats>;

  const mergedWordCounts: Record<number, number> = {
    ...(local.wordLengthCounts ?? {}),
  };
  if (cloud.wordLengthCounts && typeof cloud.wordLengthCounts === 'object') {
    Object.entries(cloud.wordLengthCounts).forEach(([k, v]) => {
      const len = Number(k);
      if (Number.isFinite(len) && typeof v === 'number' && Number.isFinite(v)) {
        mergedWordCounts[len] = Math.max(mergedWordCounts[len] ?? 0, toNonNegInt(v));
      }
    });
  }

  const topWordsSet = new Set<string>([
    ...(local.topWords ?? []),
    ...(Array.isArray(cloud.topWords) ? cloud.topWords : []),
  ]);
  const topWords = Array.from(topWordsSet)
    .filter((w) => typeof w === 'string' && w.length > 0)
    .sort((a, b) => b.length - a.length || a.localeCompare(b, 'es'))
    .slice(0, 14);

  const cloudLongest =
    typeof cloud.longestWord === 'string' ? cloud.longestWord : '';
  const longestWord =
    cloudLongest.length > (local.longestWord ?? '').length
      ? cloudLongest
      : local.longestWord ?? '';

  const mergedDaily: Record<string, DailyRecord> = {
    ...(local.dailyRecords ?? {}),
  };
  if (cloud.dailyRecords && typeof cloud.dailyRecords === 'object') {
    Object.entries(cloud.dailyRecords).forEach(([k, v]) => {
      if (!v || typeof v !== 'object') return;
      const existing = mergedDaily[k];
      if (!existing) {
        mergedDaily[k] = v;
      } else {
        mergedDaily[k] = {
          ...existing,
          cifrasCompleted: existing.cifrasCompleted || v.cifrasCompleted,
          cifrasPoints: Math.max(existing.cifrasPoints, v.cifrasPoints ?? 0),
          cifrasValue:
            v.cifrasPoints > existing.cifrasPoints
              ? v.cifrasValue
              : existing.cifrasValue,
          cifrasTarget: existing.cifrasTarget || v.cifrasTarget,
          letrasCompleted: existing.letrasCompleted || v.letrasCompleted,
          letrasPoints: Math.max(existing.letrasPoints, v.letrasPoints ?? 0),
          letrasWord:
            (v.letrasWord?.length ?? 0) > (existing.letrasWord?.length ?? 0)
              ? v.letrasWord
              : existing.letrasWord,
          totalPoints: Math.max(existing.totalPoints, v.totalPoints ?? 0),
        };
      }
    });
  }

  const mergedClaimed: Record<string, string[]> = {
    ...(local.claimedDailyMissions ?? {}),
  };
  if (
    cloud.claimedDailyMissions &&
    typeof cloud.claimedDailyMissions === 'object'
  ) {
    Object.entries(cloud.claimedDailyMissions).forEach(([k, v]) => {
      if (!Array.isArray(v)) return;
      mergedClaimed[k] = Array.from(
        new Set([...(mergedClaimed[k] ?? []), ...v]),
      );
    });
  }

  const historyMap = new Map<string, RoundHistoryEntry>();
  [
    ...(Array.isArray(cloud.history) ? cloud.history : []),
    ...(local.history ?? []),
  ].forEach((entry) => {
    if (entry && typeof entry === 'object' && entry.id) {
      historyMap.set(entry.id, entry);
    }
  });
  const history = Array.from(historyMap.values())
    .sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))
    .slice(0, 60);

  const puzzleMap = new Map<string, SavedPuzzle>();
  [
    ...(Array.isArray(cloud.savedPuzzles) ? cloud.savedPuzzles : []),
    ...(local.savedPuzzles ?? []),
  ].forEach((p) => {
    if (p && typeof p === 'object' && (p.shareCode || p.id)) {
      puzzleMap.set(p.shareCode || p.id, p);
    }
  });
  const savedPuzzles = Array.from(puzzleMap.values())
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    .slice(0, 30);

  const localCh = local.challenges ?? DEFAULT_CHALLENGES;
  const cloudCh = cloud.challenges ?? DEFAULT_CHALLENGES;

  const merged: PlayerStats = {
    ...DEFAULT_STATS,
    gamesPlayed: Math.max(local.gamesPlayed, toNonNegInt(cloud.gamesPlayed)),
    roundsPlayed: Math.max(local.roundsPlayed, toNonNegInt(cloud.roundsPlayed)),
    totalPoints: Math.max(local.totalPoints, toNonNegInt(cloud.totalPoints)),
    exactCifrasCount: Math.max(
      local.exactCifrasCount,
      toNonNegInt(cloud.exactCifrasCount),
    ),
    approxCifrasCount: Math.max(
      local.approxCifrasCount,
      toNonNegInt(cloud.approxCifrasCount),
    ),
    cifrasRounds: Math.max(local.cifrasRounds, toNonNegInt(cloud.cifrasRounds)),
    letrasRounds: Math.max(local.letrasRounds, toNonNegInt(cloud.letrasRounds)),
    validLetrasCount: Math.max(
      local.validLetrasCount,
      toNonNegInt(cloud.validLetrasCount),
    ),
    longestWord,
    topWords,
    wordLengthCounts: mergedWordCounts,
    currentStreak: Math.max(
      local.currentStreak,
      toNonNegInt(cloud.currentStreak),
    ),
    bestStreak: Math.max(local.bestStreak, toNonNegInt(cloud.bestStreak)),
    survivalBestRounds: Math.max(
      local.survivalBestRounds,
      toNonNegInt(cloud.survivalBestRounds),
    ),
    bombaBestScore: Math.max(
      local.bombaBestScore,
      toNonNegInt(cloud.bombaBestScore),
    ),
    dueloFinalWins: Math.max(
      local.dueloFinalWins,
      toNonNegInt(cloud.dueloFinalWins),
    ),
    cpuWins: Math.max(local.cpuWins, toNonNegInt(cloud.cpuWins)),
    cpuLosses: Math.max(local.cpuLosses, toNonNegInt(cloud.cpuLosses)),
    cpuDraws: Math.max(local.cpuDraws, toNonNegInt(cloud.cpuDraws)),
    dailyRecords: mergedDaily,
    claimedDailyMissions: mergedClaimed,
    history,
    savedPuzzles,
    challenges: {
      anagramSolved: Math.max(
        localCh.anagramSolved,
        toNonNegInt(cloudCh.anagramSolved),
      ),
      anagramBestStreak: Math.max(
        localCh.anagramBestStreak,
        toNonNegInt(cloudCh.anagramBestStreak),
      ),
      mentalBestScore: Math.max(
        localCh.mentalBestScore,
        toNonNegInt(cloudCh.mentalBestScore),
      ),
      ladderBestChain: Math.max(
        localCh.ladderBestChain,
        toNonNegInt(cloudCh.ladderBestChain),
      ),
      familyBestCount: Math.max(
        localCh.familyBestCount,
        toNonNegInt(cloudCh.familyBestCount),
      ),
      feverBestCount: Math.max(
        localCh.feverBestCount,
        toNonNegInt(cloudCh.feverBestCount),
      ),
      enigmaSolvedCount: Math.max(
        localCh.enigmaSolvedCount,
        toNonNegInt(cloudCh.enigmaSolvedCount),
      ),
      chainBestLength: Math.max(
        localCh.chainBestLength,
        toNonNegInt(cloudCh.chainBestLength),
      ),
      equationBestStreak: Math.max(
        localCh.equationBestStreak,
        toNonNegInt(cloudCh.equationBestStreak),
      ),
    },
    unlockedAchievements: Array.from(
      new Set([
        ...(local.unlockedAchievements ?? []),
        ...(Array.isArray(cloud.unlockedAchievements)
          ? cloud.unlockedAchievements
          : []),
      ]),
    ).slice(0, 40),
  };

  return evaluateAchievements(merged).updated;
}
