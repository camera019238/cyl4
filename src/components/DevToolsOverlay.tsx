import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Award,
  Ban,
  Bug,
  Check,
  Calculator,
  Code2,
  Copy,
  CornerDownLeft,
  CornerDownRight,
  CornerUpLeft,
  CornerUpRight,
  Database,
  Flame,
  Gamepad2,
  Globe,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
  Volume2,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { generateCifrasRound, solveCifras } from '../engine/cifras';
import {
  clearDevLogs,
  type DevLogEntry,
  type DevLogLevel,
  pushDevLog,
  subscribeDevLogs,
} from '../engine/devtoolsLog';
import { dictionaryEngine, type DictionaryStats } from '../engine/dictionary';
import { verifyWordViaApi } from '../engine/letrasApi';
import { soundEngine, type SoundEffectType } from '../engine/sound';
import {
  ACHIEVEMENTS,
  type AppSettings,
  DEFAULT_CHALLENGES,
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  evaluateAchievements,
  getPlayerRank,
  getTodayDateKey,
  normalizeImportedStats,
  type PlayerStats,
  resetPlayerStats,
  type RoundHistoryEntry,
  type SavedPuzzle,
  saveStats,
  SECRET_STUDIO_THEMES,
} from '../engine/storage';

export type DevNavTab =
  | 'plato'
  | 'multijugador'
  | 'diario'
  | 'desafios'
  | 'diccionario'
  | 'estadisticas';

interface DevToolsOverlayProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onChangeSettings: (next: AppSettings) => void;
  stats: PlayerStats;
  onChangeStats: (next: PlayerStats) => void;
  dictStats: DictionaryStats;
  onJumpTab: (tab: DevNavTab) => void;
  onJumpPage: (page: 'lobby' | 'modes' | 'game') => void;
  onReplayIntro: () => void;
  onTestAchievementToast?: () => void;
}

type DevTabId = 'consola' | 'simulador' | 'flags' | 'red' | 'storage';

import type { DevToolsCornerPosition } from '../engine/storage';

const DEV_TABS: {
  id: DevTabId;
  label: string;
  googleLabel: string;
  shortLabel: string;
  icon: typeof Terminal;
}[] = [
  { id: 'consola', label: 'Consola & CLI', googleLabel: 'Console', shortLabel: 'Console', icon: Terminal },
  { id: 'simulador', label: 'Estado & Solvers', googleLabel: 'Elements', shortLabel: 'Estado', icon: Bug },
  { id: 'flags', label: 'Matriz Flags (about:config)', googleLabel: 'Flags', shortLabel: 'Flags', icon: Sliders },
  { id: 'red', label: 'Red, Firebase & SW', googleLabel: 'Network', shortLabel: 'Red', icon: Wifi },
  { id: 'storage', label: 'Storage & JSON', googleLabel: 'Application', shortLabel: 'App', icon: Database },
];

const CORNER_ORDER: DevToolsCornerPosition[] = [
  'bottom-right',
  'bottom-left',
  'top-left',
  'top-right',
];

const SOUND_FX_ALL: SoundEffectType[] = [
  'tick',
  'urgent',
  'tile',
  'undo',
  'error',
  'hint',
  'win',
  'exact',
  'gong',
  'combo',
  'lifeLost',
  'levelUp',
  'victory',
  'defeat',
  'wordHit',
  'wildcard',
];

function formatTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

export function DevToolsOverlay({
  open,
  onClose,
  settings,
  onChangeSettings,
  stats,
  onChangeStats,
  dictStats,
  onJumpTab,
  onJumpPage,
  onReplayIntro,
  onTestAchievementToast,
}: DevToolsOverlayProps) {
  const { user, profile, isVerified } = useAuth();
  const [activeTab, setActiveTab] = useState<DevTabId>('consola');
  const [logs, setLogs] = useState<DevLogEntry[]>([]);
  const [logFilter, setLogFilter] = useState<'all' | DevLogLevel>('all');
  const [logSearch, setLogSearch] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const [cliInput, setCliInput] = useState('');
  const [cliHistory, setCliHistory] = useState<string[]>([]);
  const [cliHistIdx, setCliHistIdx] = useState(-1);
  const [copiedFlag, setCopiedFlag] = useState(false);

  // Simulator / Solvers state
  const [simTarget, setSimTarget] = useState('742');
  const [simNumbers, setSimNumbers] = useState('100, 75, 8, 4, 2, 1');
  const [simCifrasResult, setSimCifrasResult] = useState<string>('');
  const [simRack, setSimRack] = useState('C,A,M,I,S,E,T,A,S,R');
  const [simWordTest, setSimWordTest] = useState('CAMISETAS');
  const [simLetrasResult, setSimLetrasResult] = useState<string>('');

  // Flags matrix state
  const [flagSearch, setFlagSearch] = useState('');
  const [rawSettingsJson, setRawSettingsJson] = useState('');
  const [jsonStatus, setJsonStatus] = useState<string | null>(null);

  // Network & SW state
  const [apiPingResult, setApiPingResult] = useState<string | null>(null);
  const [pinging, setPinging] = useState(false);
  const [swInfo, setSwInfo] = useState<string[]>([]);
  const [cacheNames, setCacheNames] = useState<string[]>([]);

  // Storage inspector state
  const [storageKeys, setStorageKeys] = useState<{ key: string; bytes: number }[]>([]);
  const [selectedStorageKey, setSelectedStorageKey] = useState<string | null>(null);
  const [selectedStorageValue, setSelectedStorageValue] = useState<string>('');

  const logsEndRef = useRef<HTMLDivElement | null>(null);
  const cliInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsub = subscribeDevLogs(setLogs);
    return unsub;
  }, []);

  useEffect(() => {
    if (open && activeTab === 'consola') {
      window.setTimeout(() => cliInputRef.current?.focus(), 60);
    }
  }, [open, activeTab]);

  useEffect(() => {
    if (open && autoScroll && activeTab === 'consola') {
      logsEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [logs, open, autoScroll, activeTab]);

  const refreshStorageKeys = useCallback(() => {
    try {
      const list: { key: string; bytes: number }[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        const val = localStorage.getItem(k) ?? '';
        list.push({ key: k, bytes: new Blob([val]).size });
      }
      list.sort((a, b) => a.key.localeCompare(b.key));
      setStorageKeys(list);
      if (selectedStorageKey) {
        setSelectedStorageValue(localStorage.getItem(selectedStorageKey) ?? '');
      }
    } catch {
      setStorageKeys([]);
    }
  }, [selectedStorageKey]);

  const refreshSwAndCache = useCallback(async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        setSwInfo(
          regs.map(
            (r, i) =>
              `SW #${i + 1}: scope=${r.scope} state=${r.active?.state ?? r.installing?.state ?? 'unknown'}`,
          ),
        );
      } else {
        setSwInfo(['ServiceWorker API no disponible en este contexto.']);
      }
    } catch (e) {
      setSwInfo([`Error leyendo SW: ${String(e)}`]);
    }
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        setCacheNames(keys);
      }
    } catch {
      setCacheNames([]);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setRawSettingsJson(JSON.stringify(settings, null, 2));
    refreshStorageKeys();
    void refreshSwAndCache();
  }, [open, settings, refreshStorageKeys, refreshSwAndCache]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((entry) => {
      if (logFilter !== 'all' && entry.level !== logFilter) return false;
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        entry.source.toLowerCase().includes(q) ||
        entry.level.toLowerCase().includes(q)
      );
    });
  }, [logs, logFilter, logSearch]);

  const runCliCommand = useCallback(
    async (raw: string) => {
      const cmd = raw.trim();
      if (!cmd) return;
      pushDevLog('info', 'cli>', cmd);
      setCliHistory((prev) => [cmd, ...prev.slice(0, 39)]);
      setCliHistIdx(-1);

      const lower = cmd.toLowerCase();
      const parts = cmd.split(/\s+/);
      const head = (parts[0] ?? '').toLowerCase();

      if (lower === 'help' || lower === '?') {
        pushDevLog(
          'info',
          'cli',
          [
            'Comandos generales: help | help records | status | clear | health | word <PALABRA> | solve cifras <obj> <n1,n2,...> | solve letras <L1,L2,...> | sound <fx> | devtools.corner [on|off|pos] | devtools.google [on|off] | settings.reset | close',
            'Editor Récords: records.help | records.show | records.set <campo> <valor> | records.add <campo> <delta> | records.word <PALABRA> | records.achievement <unlock|lock|all|none|list> [id] | records.daily <fecha|today> <cifrasPts> <letrasPts> [palabra] | records.puzzle.add <cifras|letras> <etiqueta> <optimo> | records.history.add <cifras|letras> <resp> <obj> <pts> | records.preset <novato|campeon|leyenda> | records.max | records.reset',
          ].join('\n'),
        );
        return;
      }

      if (lower === 'help records' || lower === 'records.help' || lower === 'stats.help') {
        pushDevLog(
          'info',
          'records.help',
          [
            'Campos numéricos (records.set / records.add): totalPoints, gamesPlayed, roundsPlayed, exactCifrasCount, approxCifrasCount, cifrasRounds, letrasRounds, validLetrasCount, currentStreak, bestStreak, survivalBestRounds, dueloFinalWins, cpuWins, cpuLosses, cpuDraws, challenges.anagramSolved, challenges.anagramBestStreak, challenges.mentalBestScore, challenges.ladderBestChain, challenges.familyBestCount, wordLength.<2..10>',
            'Otros campos (records.set): longestWord <PALABRA|-> | topWords <P1,P2,...|clear> | unlockedAchievements <id1,id2|all|none>',
            'Colecciones: records.word <PAL> / records.word.remove <PAL> / records.word.clear | records.daily <YYYY-MM-DD|today> <cPts> <lPts> [palabra] / records.daily.remove <fecha> / records.daily.clear | records.puzzle.add <cifras|letras> <etiqueta> <optimo> / records.puzzle.remove <id> / records.puzzle.clear | records.history.add <cifras|letras> <resp> <obj> <pts> [optimo] / records.history.remove <idx|id> / records.history.clear',
            'Atajos: records.show [campo] | records.preset <novato|campeon|leyenda> | records.max | records.reset | records.json <JSON>',
          ].join('\n'),
        );
        return;
      }

      // Secret thematic palette command — intentionally omitted from help & UI hints
      if (head === 'chroma' || head === 'tema.secreto' || head === 'prism') {
        const arg = (parts[1] ?? '').toLowerCase();
        if (arg === 'list') {
          pushDevLog(
            'info',
            'chroma',
            `Paletas secretas: ${SECRET_STUDIO_THEMES.map((t, i) => `${i + 1}:${t.id} (${t.label})`).join(' · ')} | reset`,
          );
          return;
        }
        if (arg === 'reset' || arg === 'off' || arg === 'normal' || arg === 'default') {
          onChangeSettings({ ...settings, studioTheme: 'tv_azul' });
          soundEngine.play('tick');
          pushDevLog('info', 'chroma', 'Paleta restaurada a tv_azul.');
          return;
        }
        let targetTheme = SECRET_STUDIO_THEMES.find((t, idx) => {
          if (!arg) return false;
          return (
            t.id === arg ||
            String(idx + 1) === arg ||
            t.id.startsWith(arg) ||
            t.label.toLowerCase().includes(arg)
          );
        });
        if (!targetTheme) {
          if (arg && arg !== 'next') {
            pushDevLog('warn', 'chroma', `Paleta secreta no encontrada: "${arg}". Usa "chroma list".`);
            return;
          }
          const currentIdx = SECRET_STUDIO_THEMES.findIndex((t) => t.id === settings.studioTheme);
          const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % SECRET_STUDIO_THEMES.length : 0;
          targetTheme = SECRET_STUDIO_THEMES[nextIdx];
        }
        onChangeSettings({ ...settings, studioTheme: targetTheme.id });
        soundEngine.play('wildcard');
        pushDevLog(
          'info',
          'chroma',
          `Tema secreto activado -> ${targetTheme.label} [${targetTheme.id}]: ${targetTheme.desc}`,
        );
        return;
      }

      if (lower === 'clear') {
        clearDevLogs();
        return;
      }

      if (lower === 'close' || lower === 'exit') {
        onClose();
        return;
      }

      if (lower === 'status') {
        pushDevLog(
          'info',
          'status',
          `online=${navigator.onLine} | dict=${dictStats.loaded ? dictStats.baseWordsCount : 'loading'} palabras (${dictStats.sourceName}) | auth=${user ? `${user.email ?? user.uid} (verified=${isVerified})` : 'guest'} | pts=${stats.totalPoints} | exactos=${stats.exactCifrasCount}`,
        );
        return;
      }

      if (lower === 'health') {
        try {
          const t0 = performance.now();
          const res = await fetch('/api/health');
          const txt = await res.text();
          pushDevLog(
            'net',
            'health',
            `HTTP ${res.status} (${Math.round(performance.now() - t0)}ms): ${txt}`,
          );
        } catch (err) {
          pushDevLog('error', 'health', String(err));
        }
        return;
      }

      if (lower === 'settings.reset') {
        onChangeSettings({ ...DEFAULT_SETTINGS });
        pushDevLog('warn', 'cli', 'AppSettings restaurado a DEFAULT_SETTINGS.');
        return;
      }

      if (head === 'devtools.corner') {
        const arg = (parts[1] ?? 'toggle').toLowerCase();
        if (CORNER_ORDER.includes(arg as DevToolsCornerPosition)) {
          onChangeSettings({
            ...settings,
            devToolsCornerMode: true,
            devToolsCornerPosition: arg as DevToolsCornerPosition,
          });
          pushDevLog('info', 'devtools', `Modo esquina activo en ${arg}.`);
          return;
        }
        const nextVal =
          arg === 'on' || arg === 'true'
            ? true
            : arg === 'off' || arg === 'false'
              ? false
              : !settings.devToolsCornerMode;
        onChangeSettings({ ...settings, devToolsCornerMode: nextVal });
        pushDevLog('info', 'devtools', `devToolsCornerMode = ${nextVal}`);
        return;
      }

      if (head === 'devtools.google') {
        const arg = (parts[1] ?? 'toggle').toLowerCase();
        const nextVal =
          arg === 'on' || arg === 'true'
            ? true
            : arg === 'off' || arg === 'false'
              ? false
              : !settings.devToolsGoogleStyle;
        onChangeSettings({ ...settings, devToolsGoogleStyle: nextVal });
        pushDevLog('info', 'devtools', `devToolsGoogleStyle = ${nextVal}`);
        return;
      }

      // ─── Full Récords / PlayerStats Editor Suite ───────────────────────────
      if (head === 'records.show' || head === 'records.list' || head === 'records.get') {
        const fieldQuery = (parts[1] ?? '').trim();
        const rank = getPlayerRank(stats);
        if (fieldQuery) {
          const recordMap: Record<string, unknown> = {
            ...stats,
            rank,
            'challenges.anagramSolved': stats.challenges.anagramSolved,
            'challenges.anagramBestStreak': stats.challenges.anagramBestStreak,
            'challenges.mentalBestScore': stats.challenges.mentalBestScore,
            'challenges.ladderBestChain': stats.challenges.ladderBestChain,
            'challenges.familyBestCount': stats.challenges.familyBestCount,
          };
          if (fieldQuery.startsWith('wordLength.')) {
            const lenKey = Number(fieldQuery.split('.')[1]);
            pushDevLog('info', 'records', `${fieldQuery} = ${stats.wordLengthCounts[lenKey] ?? 0}`);
            return;
          }
          if (fieldQuery in recordMap) {
            pushDevLog(
              'info',
              'records',
              `${fieldQuery} = ${JSON.stringify(recordMap[fieldQuery])}`,
            );
            return;
          }
          pushDevLog('warn', 'records', `Campo "${fieldQuery}" no encontrado.`);
          return;
        }
        pushDevLog(
          'info',
          'records',
          [
            `Rango: Niv.${rank.level} "${rank.title}" (${rank.currentXp} XP)`,
            `Partidas=${stats.gamesPlayed} | Rondas=${stats.roundsPlayed} | Puntos=${stats.totalPoints} | Racha=${stats.currentStreak}/${stats.bestStreak}`,
            `Cifras: rondas=${stats.cifrasRounds}, exactas=${stats.exactCifrasCount}, aprox=${stats.approxCifrasCount} | Supervivencia=${stats.survivalBestRounds} | DueloFinal=${stats.dueloFinalWins}`,
            `Letras: rondas=${stats.letrasRounds}, válidas=${stats.validLetrasCount}, récord="${stats.longestWord || '—'}", topWords=[${stats.topWords.join(', ')}]`,
            `CPU: W=${stats.cpuWins} / D=${stats.cpuDraws} / L=${stats.cpuLosses} | Longitudes=${JSON.stringify(stats.wordLengthCounts)}`,
            `Desafíos: ${JSON.stringify(stats.challenges)}`,
            `Logros (${stats.unlockedAchievements.length}/${ACHIEVEMENTS.length}): [${stats.unlockedAchievements.join(', ')}]`,
            `Diarios=${Object.keys(stats.dailyRecords).length} | Cuaderno=${stats.savedPuzzles.length} | Historial=${stats.history.length}`,
          ].join('\n'),
        );
        return;
      }

      if (head === 'records.reset' || head === 'stats.reset') {
        const fresh = resetPlayerStats();
        onChangeStats(fresh);
        soundEngine.play('undo');
        pushDevLog('warn', 'records', 'Todos los Récords y estadísticas han sido reiniciados.');
        return;
      }

      if (head === 'records.eval') {
        const { updated, newlyUnlocked } = evaluateAchievements(stats);
        saveStats(updated);
        onChangeStats(updated);
        pushDevLog(
          'info',
          'records',
          `Logros re-evaluados. Total=${updated.unlockedAchievements.length} (+${newlyUnlocked.length} nuevos).`,
        );
        return;
      }

      if (head === 'records.json') {
        const jsonRaw = cmd.slice(parts[0].length).trim();
        if (!jsonRaw) {
          pushDevLog('error', 'records', 'Uso: records.json {"totalPoints": 1500, ...}');
          return;
        }
        try {
          const parsed = JSON.parse(jsonRaw) as Partial<PlayerStats>;
          const merged = normalizeImportedStats({
            ...stats,
            ...parsed,
            challenges: {
              ...stats.challenges,
              ...(parsed.challenges ?? {}),
            },
          });
          if (!merged) {
            pushDevLog('error', 'records', 'JSON inválido para PlayerStats.');
            return;
          }
          onChangeStats(merged);
          soundEngine.play('exact');
          pushDevLog('info', 'records', 'Parche JSON aplicado directamente a Récords.');
        } catch (err) {
          pushDevLog('error', 'records', `Error JSON: ${String(err)}`);
        }
        return;
      }

      if (head === 'records.max' || head === 'records.preset') {
        const presetName = head === 'records.max' ? 'leyenda' : (parts[1] ?? 'leyenda').toLowerCase();
        const today = getTodayDateKey();
        if (presetName === 'novato') {
          const next: PlayerStats = {
            ...DEFAULT_STATS,
            gamesPlayed: 3,
            roundsPlayed: 12,
            totalPoints: 145,
            exactCifrasCount: 2,
            approxCifrasCount: 4,
            cifrasRounds: 6,
            letrasRounds: 6,
            validLetrasCount: 5,
            longestWord: 'PLATO',
            topWords: ['PLATO', 'SOLAR', 'TREN'],
            wordLengthCounts: { 4: 2, 5: 3 },
            currentStreak: 2,
            bestStreak: 3,
            survivalBestRounds: 3,
            dueloFinalWins: 0,
            cpuWins: 1,
            cpuLosses: 1,
            cpuDraws: 1,
            challenges: {
              ...DEFAULT_CHALLENGES,
              anagramSolved: 1,
              anagramBestStreak: 1,
              mentalBestScore: 22,
              ladderBestChain: 3,
              familyBestCount: 4,
            },
            dailyRecords: {},
            history: [
              {
                id: `dev-hist-${Date.now()}-1`,
                timestamp: Date.now() - 120000,
                mode: 'partida',
                phase: 'cifras',
                targetOrRack: '540',
                userAnswer: '540',
                userPoints: 10,
                bestPossible: '540',
                isPerfect: true,
              },
              {
                id: `dev-hist-${Date.now()}-2`,
                timestamp: Date.now() - 60000,
                mode: 'partida',
                phase: 'letras',
                targetOrRack: 'P,L,A,T,O,S,R,E,N,A',
                userAnswer: 'PLATO',
                userPoints: 5,
                bestPossible: 'PLATOS',
                isPerfect: false,
              },
            ],
            savedPuzzles: [],
            unlockedAchievements: [],
          };
          const { updated } = evaluateAchievements(next);
          saveStats(updated);
          onChangeStats(updated);
          soundEngine.play('levelUp');
          pushDevLog('info', 'records', 'Preset "novato" aplicado a Récords.');
          return;
        }
        if (presetName === 'campeon') {
          const next: PlayerStats = {
            ...DEFAULT_STATS,
            gamesPlayed: 24,
            roundsPlayed: 118,
            totalPoints: 960,
            exactCifrasCount: 14,
            approxCifrasCount: 31,
            cifrasRounds: 58,
            letrasRounds: 60,
            validLetrasCount: 52,
            longestWord: 'ALMIRANTE',
            topWords: ['ALMIRANTE', 'PLATINOS', 'CONCURSO', 'ESTRELLA', 'CALCULOS'],
            wordLengthCounts: { 3: 4, 4: 8, 5: 12, 6: 11, 7: 9, 8: 6, 9: 2 },
            currentStreak: 6,
            bestStreak: 8,
            survivalBestRounds: 7,
            dueloFinalWins: 3,
            cpuWins: 9,
            cpuLosses: 4,
            cpuDraws: 2,
            challenges: {
              ...DEFAULT_CHALLENGES,
              anagramSolved: 5,
              anagramBestStreak: 4,
              mentalBestScore: 48,
              ladderBestChain: 7,
              familyBestCount: 9,
            },
            dailyRecords: {
              [today]: {
                dateKey: today,
                cifrasCompleted: true,
                cifrasPoints: 10,
                cifrasValue: 742,
                cifrasTarget: 742,
                letrasCompleted: true,
                letrasPoints: 9,
                letrasWord: 'ALMIRANTE',
                totalPoints: 19,
              },
            },
            history: [
              {
                id: `dev-hist-${Date.now()}-1`,
                timestamp: Date.now() - 180000,
                mode: 'duelo_cpu',
                phase: 'cifras',
                targetOrRack: '742',
                userAnswer: '742',
                userPoints: 10,
                bestPossible: '742',
                isPerfect: true,
              },
              {
                id: `dev-hist-${Date.now()}-2`,
                timestamp: Date.now() - 90000,
                mode: 'duelo_cpu',
                phase: 'letras',
                targetOrRack: 'A,L,M,I,R,A,N,T,E,S',
                userAnswer: 'ALMIRANTE',
                userPoints: 9,
                bestPossible: 'ALMIRANTES',
                isPerfect: false,
              },
            ],
            savedPuzzles: [
              {
                id: `dev-pz-${Date.now()}`,
                phase: 'cifras',
                label: 'Objetivo 742 [100, 75, 8, 4, 2, 1]',
                target: 742,
                numbers: [100, 75, 8, 4, 2, 1],
                bestPossible: '(100 - 8) × 8 + 6 = 742',
                shareCode: 'C-742-CAMP',
                createdAt: Date.now(),
              },
            ],
            unlockedAchievements: [],
          };
          const { updated } = evaluateAchievements(next);
          saveStats(updated);
          onChangeStats(updated);
          soundEngine.play('levelUp');
          pushDevLog('info', 'records', 'Preset "campeon" aplicado a Récords.');
          return;
        }
        if (presetName === 'leyenda' || presetName === 'max') {
          const next: PlayerStats = {
            ...DEFAULT_STATS,
            gamesPlayed: 85,
            roundsPlayed: 420,
            totalPoints: 3450,
            exactCifrasCount: 64,
            approxCifrasCount: 112,
            cifrasRounds: 210,
            letrasRounds: 210,
            validLetrasCount: 196,
            longestWord: 'MURCIELAGO',
            topWords: [
              'MURCIELAGO',
              'PROGRAMADO',
              'CATEDRALES',
              'CALCULISTA',
              'TELEVISION',
              'ESMERALDAS',
              'ESTRELLADO',
              'CONCURSOS',
            ],
            wordLengthCounts: {
              2: 4,
              3: 9,
              4: 18,
              5: 29,
              6: 41,
              7: 38,
              8: 31,
              9: 18,
              10: 8,
            },
            currentStreak: 14,
            bestStreak: 19,
            survivalBestRounds: 16,
            dueloFinalWins: 11,
            cpuWins: 32,
            cpuLosses: 5,
            cpuDraws: 3,
            challenges: {
              ...DEFAULT_CHALLENGES,
              anagramSolved: 24,
              anagramBestStreak: 11,
              mentalBestScore: 95,
              ladderBestChain: 14,
              familyBestCount: 18,
            },
            dailyRecords: {
              [today]: {
                dateKey: today,
                cifrasCompleted: true,
                cifrasPoints: 10,
                cifrasValue: 853,
                cifrasTarget: 853,
                letrasCompleted: true,
                letrasPoints: 10,
                letrasWord: 'MURCIELAGO',
                totalPoints: 20,
              },
              '2026-01-01': {
                dateKey: '2026-01-01',
                cifrasCompleted: true,
                cifrasPoints: 10,
                cifrasValue: 999,
                cifrasTarget: 999,
                letrasCompleted: true,
                letrasPoints: 9,
                letrasWord: 'CONCURSOS',
                totalPoints: 19,
              },
            },
            history: [
              {
                id: `dev-hist-${Date.now()}-1`,
                timestamp: Date.now() - 240000,
                mode: 'gran_experto',
                phase: 'letras',
                targetOrRack: 'M,U,R,C,I,E,L,A,G,O',
                userAnswer: 'MURCIELAGO',
                userPoints: 10,
                bestPossible: 'MURCIELAGO',
                isPerfect: true,
              },
              {
                id: `dev-hist-${Date.now()}-2`,
                timestamp: Date.now() - 120000,
                mode: 'gran_experto',
                phase: 'cifras',
                targetOrRack: '853',
                userAnswer: '853',
                userPoints: 10,
                bestPossible: '853',
                isPerfect: true,
              },
            ],
            savedPuzzles: [
              {
                id: `dev-pz-${Date.now()}-1`,
                phase: 'cifras',
                label: 'Objetivo 853 [100, 50, 7, 5, 3, 2]',
                target: 853,
                numbers: [100, 50, 7, 5, 3, 2],
                bestPossible: '(100 + 7) × (5 + 3) - 3 = 853',
                shareCode: 'C-853-LEG',
                createdAt: Date.now(),
              },
              {
                id: `dev-pz-${Date.now()}-2`,
                phase: 'letras',
                label: 'Atril M U R C I E L A G O',
                letters: ['M', 'U', 'R', 'C', 'I', 'E', 'L', 'A', 'G', 'O'],
                bestPossible: 'MURCIELAGO',
                shareCode: 'L-10-LEG',
                createdAt: Date.now() - 5000,
              },
            ],
            unlockedAchievements: ACHIEVEMENTS.map((a) => a.id),
          };
          saveStats(next);
          onChangeStats(next);
          soundEngine.play('victory');
          pushDevLog('info', 'records', 'Preset "leyenda" (máximo) aplicado a Récords.');
          return;
        }
        pushDevLog('error', 'records', 'Presets válidos: novato | campeon | leyenda');
        return;
      }

      if (head === 'records.set' || head === 'records.add' || head === 'stats.add') {
        const isStatsAddShortcut = head === 'stats.add' && parts.length === 2;
        const rawField = isStatsAddShortcut ? 'totalPoints' : (parts[1] ?? '').trim();
        const rawVal = isStatsAddShortcut
          ? (parts[1] ?? '100')
          : cmd
              .slice(parts[0].length)
              .trim()
              .slice(rawField.length)
              .trim();

        if (!rawField) {
          pushDevLog('error', 'records', `Uso: ${head} <campo> <valor> (escribe "help records")`);
          return;
        }

        const isAdd = head === 'records.add' || head === 'stats.add';
        const numericTopFields = new Set<keyof PlayerStats>([
          'gamesPlayed',
          'roundsPlayed',
          'totalPoints',
          'exactCifrasCount',
          'approxCifrasCount',
          'cifrasRounds',
          'letrasRounds',
          'validLetrasCount',
          'currentStreak',
          'bestStreak',
          'survivalBestRounds',
          'dueloFinalWins',
          'cpuWins',
          'cpuLosses',
          'cpuDraws',
        ]);
        const challengeFields = new Set([
          'anagramSolved',
          'anagramBestStreak',
          'mentalBestScore',
          'ladderBestChain',
          'familyBestCount',
        ]);

        const fieldAliasMap: Record<string, string> = {
          points: 'totalPoints',
          pts: 'totalPoints',
          puntos: 'totalPoints',
          games: 'gamesPlayed',
          partidas: 'gamesPlayed',
          rounds: 'roundsPlayed',
          rondas: 'roundsPlayed',
          exactas: 'exactCifrasCount',
          exact: 'exactCifrasCount',
          aprox: 'approxCifrasCount',
          streak: 'currentStreak',
          racha: 'currentStreak',
          mejorRacha: 'bestStreak',
          wins: 'cpuWins',
          losses: 'cpuLosses',
          draws: 'cpuDraws',
          survival: 'survivalBestRounds',
          duelo: 'dueloFinalWins',
          oculta: 'challenges.anagramSolved',
          ocultas: 'challenges.anagramSolved',
          calculo: 'challenges.mentalBestScore',
          escalera: 'challenges.ladderBestChain',
          familia: 'challenges.familyBestCount',
        };
        const field = fieldAliasMap[rawField] ?? rawField;

        if (numericTopFields.has(field as keyof PlayerStats)) {
          const n = Number(rawVal);
          if (!Number.isFinite(n)) {
            pushDevLog('error', 'records', `Valor numérico inválido: "${rawVal}"`);
            return;
          }
          const key = field as keyof PlayerStats;
          const prevVal = Number(stats[key] ?? 0);
          const nextVal = Math.max(0, Math.round(isAdd ? prevVal + n : n));
          const patch: Partial<PlayerStats> = { [key]: nextVal };
          if (key === 'currentStreak' && nextVal > stats.bestStreak) {
            patch.bestStreak = nextVal;
          }
          const { updated } = evaluateAchievements({ ...stats, ...patch });
          saveStats(updated);
          onChangeStats(updated);
          soundEngine.play('exact');
          pushDevLog('info', 'records', `${key} = ${nextVal}`);
          return;
        }

        const chName = field.startsWith('challenges.') ? field.slice('challenges.'.length) : field;
        if (challengeFields.has(chName)) {
          const n = Number(rawVal);
          if (!Number.isFinite(n)) {
            pushDevLog('error', 'records', `Valor numérico inválido: "${rawVal}"`);
            return;
          }
          const chKey = chName as keyof PlayerStats['challenges'];
          const prevVal = stats.challenges[chKey] ?? 0;
          const nextVal = Math.max(0, Math.round(isAdd ? prevVal + n : n));
          const { updated } = evaluateAchievements({
            ...stats,
            challenges: {
              ...stats.challenges,
              [chKey]: nextVal,
            },
          });
          saveStats(updated);
          onChangeStats(updated);
          soundEngine.play('exact');
          pushDevLog('info', 'records', `challenges.${chKey} = ${nextVal}`);
          return;
        }

        if (field.startsWith('wordLength.') || field.startsWith('len.')) {
          const lenNum = Number(field.split('.')[1]);
          const n = Number(rawVal);
          if (!Number.isInteger(lenNum) || lenNum < 2 || lenNum > 15 || !Number.isFinite(n)) {
            pushDevLog('error', 'records', 'Uso: records.set wordLength.<2..10> <cantidad>');
            return;
          }
          const prevVal = stats.wordLengthCounts[lenNum] ?? 0;
          const nextVal = Math.max(0, Math.round(isAdd ? prevVal + n : n));
          const updatedCounts = { ...stats.wordLengthCounts, [lenNum]: nextVal };
          if (nextVal === 0) delete updatedCounts[lenNum];
          const updated: PlayerStats = { ...stats, wordLengthCounts: updatedCounts };
          saveStats(updated);
          onChangeStats(updated);
          soundEngine.play('tick');
          pushDevLog('info', 'records', `wordLengthCounts[${lenNum}] = ${nextVal}`);
          return;
        }

        if (isAdd) {
          pushDevLog('error', 'records', `"${field}" no admite suma incremental.`);
          return;
        }

        if (field === 'longestWord') {
          const clean = rawVal === '-' || rawVal === '""' || rawVal === 'none' || rawVal === 'clear'
            ? ''
            : rawVal.toUpperCase().replace(/[^A-ZÑ]/g, '');
          const { updated } = evaluateAchievements({ ...stats, longestWord: clean });
          saveStats(updated);
          onChangeStats(updated);
          soundEngine.play('wordHit');
          pushDevLog('info', 'records', `longestWord = "${clean || '—'}"`);
          return;
        }

        if (field === 'topWords') {
          const list =
            rawVal === 'none' || rawVal === 'clear' || rawVal === '[]'
              ? []
              : rawVal
                  .split(/[,\s]+/)
                  .map((w) => w.toUpperCase().replace(/[^A-ZÑ]/g, ''))
                  .filter((w) => w.length >= 2);
          const unique = Array.from(new Set(list)).slice(0, 14);
          const longest = unique.reduce(
            (acc, w) => (w.length > acc.length ? w : acc),
            stats.longestWord,
          );
          const { updated } = evaluateAchievements({
            ...stats,
            topWords: unique,
            longestWord: unique.length === 0 ? stats.longestWord : longest,
          });
          saveStats(updated);
          onChangeStats(updated);
          soundEngine.play('wordHit');
          pushDevLog('info', 'records', `topWords = [${unique.join(', ')}]`);
          return;
        }

        if (field === 'unlockedAchievements' || field === 'achievements') {
          const lowerVal = rawVal.toLowerCase();
          let nextList: string[] = [];
          if (lowerVal === 'all') {
            nextList = ACHIEVEMENTS.map((a) => a.id);
          } else if (lowerVal === 'none' || lowerVal === 'clear' || lowerVal === '[]') {
            nextList = [];
          } else {
            const validIds = new Set(ACHIEVEMENTS.map((a) => a.id));
            nextList = rawVal
              .split(/[,\s]+/)
              .map((s) => s.trim())
              .filter((s) => validIds.has(s));
          }
          const updated: PlayerStats = { ...stats, unlockedAchievements: nextList };
          saveStats(updated);
          onChangeStats(updated);
          soundEngine.play('levelUp');
          pushDevLog('info', 'records', `unlockedAchievements = [${nextList.join(', ')}]`);
          return;
        }

        pushDevLog('error', 'records', `Campo desconocido: "${rawField}". Escribe "help records".`);
        return;
      }

      if (head === 'records.word') {
        const w = (parts[1] ?? '').toUpperCase().replace(/[^A-ZÑ]/g, '');
        if (w.length < 2) {
          pushDevLog('error', 'records', 'Uso: records.word <PALABRA>');
          return;
        }
        const nextTop = Array.from(new Set([w, ...stats.topWords]))
          .sort((a, b) => b.length - a.length || a.localeCompare(b, 'es'))
          .slice(0, 14);
        const nextLongest = w.length >= stats.longestWord.length ? w : stats.longestWord;
        const nextCounts = {
          ...stats.wordLengthCounts,
          [w.length]: (stats.wordLengthCounts[w.length] ?? 0) + 1,
        };
        const { updated } = evaluateAchievements({
          ...stats,
          topWords: nextTop,
          longestWord: nextLongest,
          wordLengthCounts: nextCounts,
          validLetrasCount: stats.validLetrasCount + 1,
          letrasRounds: stats.letrasRounds + 1,
          roundsPlayed: stats.roundsPlayed + 1,
        });
        saveStats(updated);
        onChangeStats(updated);
        soundEngine.play('wordHit');
        pushDevLog('info', 'records', `Palabra "${w}" añadida. Récord="${updated.longestWord}".`);
        return;
      }

      if (head === 'records.word.remove') {
        const w = (parts[1] ?? '').toUpperCase().replace(/[^A-ZÑ]/g, '');
        const nextTop = stats.topWords.filter((item) => item !== w);
        const nextLongest =
          stats.longestWord === w
            ? nextTop.reduce((best, cur) => (cur.length > best.length ? cur : best), '')
            : stats.longestWord;
        const updated: PlayerStats = {
          ...stats,
          topWords: nextTop,
          longestWord: nextLongest,
        };
        saveStats(updated);
        onChangeStats(updated);
        pushDevLog('info', 'records', `Palabra "${w}" eliminada de topWords.`);
        return;
      }

      if (head === 'records.word.clear') {
        const updated: PlayerStats = {
          ...stats,
          topWords: [],
          longestWord: '',
          wordLengthCounts: {},
          validLetrasCount: 0,
        };
        saveStats(updated);
        onChangeStats(updated);
        pushDevLog('warn', 'records', 'topWords, longestWord y distribución léxica limpiados.');
        return;
      }

      if (head === 'records.achievement') {
        const action = (parts[1] ?? 'list').toLowerCase();
        const achId = (parts[2] ?? '').trim();
        if (action === 'list') {
          pushDevLog(
            'info',
            'records.ach',
            ACHIEVEMENTS.map(
              (a) => `${a.id} [${stats.unlockedAchievements.includes(a.id) ? 'ON' : 'off'}] (${a.title})`,
            ).join('\n'),
          );
          return;
        }
        if (action === 'all') {
          const updated: PlayerStats = {
            ...stats,
            unlockedAchievements: ACHIEVEMENTS.map((a) => a.id),
          };
          saveStats(updated);
          onChangeStats(updated);
          soundEngine.play('victory');
          pushDevLog('info', 'records.ach', 'Todos los logros desbloqueados.');
          return;
        }
        if (action === 'none' || action === 'clear') {
          const updated: PlayerStats = { ...stats, unlockedAchievements: [] };
          saveStats(updated);
          onChangeStats(updated);
          soundEngine.play('undo');
          pushDevLog('warn', 'records.ach', 'Todos los logros bloqueados.');
          return;
        }
        const targetId = action === 'unlock' || action === 'lock' ? achId : action;
        const exists = ACHIEVEMENTS.some((a) => a.id === targetId);
        if (!exists) {
          pushDevLog(
            'error',
            'records.ach',
            `ID inválido "${targetId}". Usa "records.achievement list".`,
          );
          return;
        }
        const set = new Set(stats.unlockedAchievements);
        if (action === 'lock') {
          set.delete(targetId);
        } else {
          set.add(targetId);
        }
        const updated: PlayerStats = { ...stats, unlockedAchievements: Array.from(set) };
        saveStats(updated);
        onChangeStats(updated);
        soundEngine.play(action === 'lock' ? 'undo' : 'levelUp');
        pushDevLog(
          'info',
          'records.ach',
          `Logro "${targetId}" ${action === 'lock' ? 'bloqueado' : 'desbloqueado'}.`,
        );
        return;
      }

      if (head === 'records.daily') {
        const rawDate = (parts[1] ?? 'today').toLowerCase();
        const dateKey = rawDate === 'today' ? getTodayDateKey() : parts[1];
        const cPts = Number(parts[2] ?? 10);
        const lPts = Number(parts[3] ?? 8);
        const word = (parts[4] ?? 'PLATINOS').toUpperCase();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !Number.isFinite(cPts) || !Number.isFinite(lPts)) {
          pushDevLog('error', 'records', 'Uso: records.daily <YYYY-MM-DD|today> <cifrasPts> <letrasPts> [palabra]');
          return;
        }
        const { updated } = evaluateAchievements({
          ...stats,
          dailyRecords: {
            ...stats.dailyRecords,
            [dateKey]: {
              dateKey,
              cifrasCompleted: true,
              cifrasPoints: Math.max(0, Math.round(cPts)),
              cifrasValue: 500,
              cifrasTarget: 500,
              letrasCompleted: true,
              letrasPoints: Math.max(0, Math.round(lPts)),
              letrasWord: word,
              totalPoints: Math.max(0, Math.round(cPts + lPts)),
            },
          },
        });
        saveStats(updated);
        onChangeStats(updated);
        soundEngine.play('exact');
        pushDevLog('info', 'records', `Reto diario ${dateKey} guardado (${word}).`);
        return;
      }

      if (head === 'records.daily.remove') {
        const dateKey = (parts[1] ?? '').toLowerCase() === 'today' ? getTodayDateKey() : parts[1];
        if (!dateKey || !(dateKey in stats.dailyRecords)) {
          pushDevLog('warn', 'records', `No existe registro diario para "${dateKey ?? ''}".`);
          return;
        }
        const nextDaily = { ...stats.dailyRecords };
        delete nextDaily[dateKey];
        const updated: PlayerStats = { ...stats, dailyRecords: nextDaily };
        saveStats(updated);
        onChangeStats(updated);
        pushDevLog('info', 'records', `Registro diario ${dateKey} eliminado.`);
        return;
      }

      if (head === 'records.daily.clear') {
        const updated: PlayerStats = { ...stats, dailyRecords: {} };
        saveStats(updated);
        onChangeStats(updated);
        pushDevLog('warn', 'records', 'Todos los retos diarios eliminados.');
        return;
      }

      if (head === 'records.puzzle.add') {
        const phaseRaw = (parts[1] ?? 'cifras').toLowerCase();
        if (phaseRaw !== 'cifras' && phaseRaw !== 'letras') {
          pushDevLog('error', 'records', 'Uso: records.puzzle.add <cifras|letras> <etiqueta> [optimo]');
          return;
        }
        const label = parts[2] || (phaseRaw === 'cifras' ? 'Objetivo 648' : 'Atril PLATINOS');
        const bestPossible = parts.slice(3).join(' ') || (phaseRaw === 'cifras' ? '648' : 'PLATINOS');
        const newPuzzle: SavedPuzzle = {
          id: `dev-pz-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          phase: phaseRaw,
          label: label.replace(/_/g, ' '),
          target: phaseRaw === 'cifras' ? 648 : undefined,
          numbers: phaseRaw === 'cifras' ? [100, 75, 8, 6, 4, 2] : undefined,
          letters:
            phaseRaw === 'letras'
              ? ['P', 'L', 'A', 'T', 'I', 'N', 'O', 'S', 'E', 'R']
              : undefined,
          bestPossible,
          shareCode: `DEV-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
          createdAt: Date.now(),
        };
        const updated: PlayerStats = {
          ...stats,
          savedPuzzles: [newPuzzle, ...stats.savedPuzzles].slice(0, 30),
        };
        saveStats(updated);
        onChangeStats(updated);
        soundEngine.play('tile');
        pushDevLog('info', 'records', `Prueba guardada en Cuaderno: ${newPuzzle.id}`);
        return;
      }

      if (head === 'records.puzzle.remove') {
        const target = parts[1] ?? '';
        const nextList = stats.savedPuzzles.filter((p) => p.id !== target && p.shareCode !== target);
        const updated: PlayerStats = { ...stats, savedPuzzles: nextList };
        saveStats(updated);
        onChangeStats(updated);
        pushDevLog('info', 'records', `Pruebas guardadas restantes: ${nextList.length}`);
        return;
      }

      if (head === 'records.puzzle.clear') {
        const updated: PlayerStats = { ...stats, savedPuzzles: [] };
        saveStats(updated);
        onChangeStats(updated);
        pushDevLog('warn', 'records', 'Cuaderno de pruebas guardadas vaciado.');
        return;
      }

      if (head === 'records.history.add') {
        const phaseRaw = (parts[1] ?? '').toLowerCase();
        if (phaseRaw !== 'cifras' && phaseRaw !== 'letras') {
          pushDevLog(
            'error',
            'records',
            'Uso: records.history.add <cifras|letras> <respuesta> <objetivo_o_atril> <puntos> [optimo]',
          );
          return;
        }
        const userAnswer = (parts[2] ?? (phaseRaw === 'cifras' ? '500' : 'PLATO')).toUpperCase();
        const targetOrRack = parts[3] ?? (phaseRaw === 'cifras' ? '500' : 'P,L,A,T,O,S,E,R,N,A');
        const userPoints = Math.max(0, Math.round(Number(parts[4] ?? 10) || 0));
        const bestPossible = parts[5] ?? userAnswer;
        const entry: RoundHistoryEntry = {
          id: `dev-hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: Date.now(),
          mode: 'partida',
          phase: phaseRaw,
          targetOrRack,
          userAnswer,
          userPoints,
          bestPossible,
          isPerfect: userPoints >= 10,
        };
        const updated: PlayerStats = {
          ...stats,
          history: [entry, ...stats.history].slice(0, 60),
        };
        saveStats(updated);
        onChangeStats(updated);
        soundEngine.play('tick');
        pushDevLog('info', 'records', `Entrada añadida al historial (${userAnswer}, +${userPoints} pts).`);
        return;
      }

      if (head === 'records.history.remove') {
        const selector = parts[1] ?? '0';
        const idx = Number(selector);
        const nextHistory =
          Number.isInteger(idx) && idx >= 0 && idx < stats.history.length
            ? stats.history.filter((_, i) => i !== idx)
            : stats.history.filter((h) => h.id !== selector);
        const updated: PlayerStats = { ...stats, history: nextHistory };
        saveStats(updated);
        onChangeStats(updated);
        pushDevLog('info', 'records', `Historial actualizado (${nextHistory.length} entradas).`);
        return;
      }

      if (head === 'records.history.clear') {
        const updated: PlayerStats = { ...stats, history: [] };
        saveStats(updated);
        onChangeStats(updated);
        pushDevLog('warn', 'records', 'Historial de rondas vaciado.');
        return;
      }

      if (head === 'sound') {
        const fx = (parts[1] ?? 'exact') as SoundEffectType;
        if (!SOUND_FX_ALL.includes(fx)) {
          pushDevLog('error', 'cli', `Efecto inválido. Disponibles: ${SOUND_FX_ALL.join(', ')}`);
          return;
        }
        soundEngine.play(fx);
        pushDevLog('info', 'cli', `Reproduciendo SFX "${fx}"`);
        return;
      }

      if (head === 'word' && parts[1]) {
        const w = parts[1].toUpperCase();
        const local = dictionaryEngine.validateWord(w);
        pushDevLog(
          local.valid ? 'info' : 'warn',
          'dict.local',
          `${w} -> valid=${local.valid} (${local.category}): ${local.detail}`,
        );
        const api = await verifyWordViaApi(w);
        if (api.ok) {
          pushDevLog(
            api.valid ? 'info' : 'warn',
            'dict.api',
            `${w} -> valid=${api.valid}: ${api.reason}`,
          );
        } else {
          pushDevLog('warn', 'dict.api', `${w} -> error=${api.error}`);
        }
        return;
      }

      if (head === 'solve' && parts[1]?.toLowerCase() === 'cifras') {
        const target = Number(parts[2]);
        const nums = parts
          .slice(3)
          .join(',')
          .split(/[,\s]+/)
          .map(Number)
          .filter((n) => Number.isFinite(n) && n > 0);
        if (!Number.isFinite(target) || nums.length < 2) {
          pushDevLog('error', 'cli', 'Uso: solve cifras <objetivo> <n1,n2,n3,n4,n5,n6>');
          return;
        }
        const sol = solveCifras(nums, target);
        pushDevLog(
          sol.exact ? 'info' : 'warn',
          'solver.cifras',
          `Objetivo ${target} con [${nums.join(', ')}] => ${sol.expression} (diff=${sol.diff}, ${sol.steps.length} pasos)`,
        );
        return;
      }

      if (head === 'solve' && parts[1]?.toLowerCase() === 'letras') {
        const letters = parts
          .slice(2)
          .join(',')
          .replace(/[^A-Za-zÑñ]/g, '')
          .toUpperCase()
          .split('');
        if (letters.length < 3) {
          pushDevLog('error', 'cli', 'Uso: solve letras <LETRAS>');
          return;
        }
        const matches = dictionaryEngine.findValidWordsForRack(letters, 12);
        pushDevLog(
          'info',
          'solver.letras',
          `[${letters.join('')}] Top ${matches.length}: ${matches.map((m) => `${m.word}(${m.length})`).join(', ') || 'ninguna'}`,
        );
        return;
      }

      pushDevLog('warn', 'cli', `Comando desconocido: "${cmd}". Escribe "help".`);
    },
    [dictStats, isVerified, onChangeSettings, onChangeStats, onClose, settings, stats, user],
  );

  const handleSolveSimCifras = () => {
    const target = Number(simTarget);
    const nums = simNumbers
      .split(/[,\s]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0);
    if (!Number.isFinite(target) || nums.length < 2) {
      setSimCifrasResult('Introduce un objetivo válido y al menos 2 números.');
      return;
    }
    const t0 = performance.now();
    const sol = solveCifras(nums, target);
    const ms = (performance.now() - t0).toFixed(2);
    const text = `${sol.exact ? 'EXACTO' : `Aproximación (diff ${sol.diff})`} en ${ms}ms:\n${sol.expression}\nPasos:\n${sol.steps.map((s, idx) => `  ${idx + 1}. ${s.text}`).join('\n') || '  (Directo)'}`;
    setSimCifrasResult(text);
    pushDevLog('info', 'dev.cifras', `${target} => ${sol.expression} (${ms}ms)`);
  };

  const handleRandomSimCifras = () => {
    const r = generateCifrasRound({
      largeCount: settings.largeNumbersCount,
      expertRange: settings.expertTargetRange,
    });
    setSimTarget(String(r.target));
    setSimNumbers(r.numbers.join(', '));
  };

  const handleSolveSimLetras = async () => {
    const letters = simRack
      .replace(/[^A-Za-zÑñ]/g, '')
      .toUpperCase()
      .split('');
    if (letters.length < 3) {
      setSimLetrasResult('Escribe al menos 3 letras.');
      return;
    }
    const t0 = performance.now();
    const matches = dictionaryEngine.findValidWordsForRack(letters, 25);
    const ms = (performance.now() - t0).toFixed(2);
    const wordCheck = simWordTest.trim()
      ? dictionaryEngine.validateWord(simWordTest.trim())
      : null;
    const summary = [
      `Atril [${letters.join(' ')}] (${ms}ms) -> ${matches.length} mejores coincidencias:`,
      matches.map((m) => `${m.word} (${m.length})`).join(' · ') || 'Sin resultados locales',
      wordCheck
        ? `\nValidación local "${simWordTest.toUpperCase()}": ${wordCheck.valid ? 'VÁLIDA' : 'INVÁLIDA'} (${wordCheck.category} · ${wordCheck.detail})`
        : '',
    ].join('\n');
    setSimLetrasResult(summary);
    pushDevLog('info', 'dev.letras', `Rack [${letters.join('')}] => ${matches[0]?.word ?? 'none'}`);
  };

  const injectStats = (patch: Partial<PlayerStats>, note: string) => {
    const { updated } = evaluateAchievements({ ...stats, ...patch });
    saveStats(updated);
    onChangeStats(updated);
    soundEngine.play('exact');
    pushDevLog('info', 'dev.stats', note);
  };

  const handleTestNetwork = async () => {
    setPinging(true);
    setApiPingResult(null);
    const lines: string[] = [];
    try {
      const t0 = performance.now();
      const h = await fetch('/api/health');
      const hBody = await h.text();
      lines.push(`/api/health -> HTTP ${h.status} (${Math.round(performance.now() - t0)}ms): ${hBody}`);
    } catch (e) {
      lines.push(`/api/health -> ERROR: ${String(e)}`);
    }
    try {
      const t1 = performance.now();
      const v = await verifyWordViaApi('PLATO');
      const ms = Math.round(performance.now() - t1);
      lines.push(
        v.ok
          ? `verifyWordViaApi("PLATO") -> valid=${v.valid} (${ms}ms): ${v.reason}`
          : `verifyWordViaApi("PLATO") -> error (${ms}ms): ${v.error}`,
      );
    } catch (e) {
      lines.push(`verifyWordViaApi("PLATO") -> ERROR: ${String(e)}`);
    }
    setApiPingResult(lines.join('\n'));
    setPinging(false);
  };

  const handlePurgeCachesAndSw = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      pushDevLog('warn', 'pwa', 'Cachés y Service Workers purgados.');
      await refreshSwAndCache();
    } catch (e) {
      pushDevLog('error', 'pwa', String(e));
    }
  };

  const settingEntries = useMemo(() => {
    const q = flagSearch.trim().toLowerCase();
    return (Object.keys(settings) as (keyof AppSettings)[])
      .sort()
      .filter((k) => !q || k.toLowerCase().includes(q));
  }, [settings, flagSearch]);

  const cornerMode = settings.devToolsCornerMode;
  const googleStyle = settings.devToolsGoogleStyle;
  const cornerPos = settings.devToolsCornerPosition ?? 'bottom-right';

  const cycleCornerPos = () => {
    const idx = CORNER_ORDER.indexOf(cornerPos);
    const next = CORNER_ORDER[(idx + 1) % CORNER_ORDER.length];
    onChangeSettings({ ...settings, devToolsCornerPosition: next });
  };

  const CornerIcon =
    cornerPos === 'bottom-left'
      ? CornerDownLeft
      : cornerPos === 'top-left'
        ? CornerUpLeft
        : cornerPos === 'top-right'
          ? CornerUpRight
          : CornerDownRight;

  const wrapperLayoutClass = cornerMode
    ? `fixed inset-0 z-[120] pointer-events-none flex p-2 sm:p-3 ${
        cornerPos === 'bottom-left'
          ? 'items-end justify-start'
          : cornerPos === 'top-left'
            ? 'items-start justify-start'
            : cornerPos === 'top-right'
              ? 'items-start justify-end'
              : 'items-end justify-end'
      }`
    : 'fixed inset-0 z-[120] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-4';

  const windowFrameClass = cornerMode
    ? googleStyle
      ? 'pointer-events-auto w-[350px] sm:w-[450px] max-w-[calc(100vw-1rem)] h-[310px] sm:h-[370px] flex flex-col bg-[#202124] border border-[#3c4043] rounded-lg shadow-[0_12px_36px_rgba(0,0,0,0.75)] overflow-hidden font-sans text-[#e8eaed]'
      : 'pointer-events-auto w-[350px] sm:w-[450px] max-w-[calc(100vw-1rem)] h-[310px] sm:h-[370px] flex flex-col bg-[#060B16] border border-cyan-500/50 rounded-xl shadow-[0_12px_38px_rgba(6,182,212,0.28)] overflow-hidden font-sans'
    : googleStyle
      ? 'w-full max-w-6xl h-[92vh] flex flex-col bg-[#202124] border border-[#3c4043] rounded-[4px] shadow-[0_16px_48px_rgba(0,0,0,0.75)] overflow-hidden font-sans text-[#e8eaed]'
      : 'w-full max-w-6xl h-[92vh] flex flex-col bg-[#060B16] border border-cyan-500/45 rounded-2xl shadow-[0_0_60px_rgba(6,182,212,0.22)] overflow-hidden font-sans';

  const bodyPadClass = cornerMode ? 'p-2 sm:p-2.5 space-y-2.5' : 'p-4 space-y-4';
  const cardClass = googleStyle
    ? `bg-[#292a2d] border border-[#3c4043] rounded ${cornerMode ? 'p-2.5 space-y-2' : 'p-3.5 space-y-2.5'}`
    : `bg-slate-900/60 border border-slate-800 rounded-xl ${cornerMode ? 'p-2.5 space-y-2' : 'p-3.5 space-y-2.5'}`;
  const preClass = googleStyle
    ? 'p-2.5 rounded bg-[#202124] border border-[#3c4043] text-[11px] font-mono text-[#e8eaed] whitespace-pre-wrap'
    : 'p-2.5 rounded-lg bg-[#030711] border border-slate-800 text-[11px] font-mono text-emerald-300 whitespace-pre-wrap';

  if (!open) return null;

  return (
    <div className={wrapperLayoutClass} onClick={cornerMode ? undefined : onClose}>
      <div className={windowFrameClass} onClick={(e) => e.stopPropagation()}>
        {googleStyle ? (
          /* Google Chrome DevTools simplified single top strip */
          <div className="flex items-center justify-between gap-1 px-1.5 bg-[#292a2d] border-b border-[#3c4043] shrink-0">
            <div className="flex items-center min-w-0 overflow-x-auto">
              <span
                className="px-1.5 py-1.5 text-[#8ab4f8] shrink-0"
                title="Modo Google DevTools"
              >
                <Code2 className="w-3.5 h-3.5" />
              </span>
              {DEV_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#8ab4f8] text-[#e8eaed] bg-[#202124]/60'
                        : 'border-transparent text-[#9aa0a6] hover:text-[#e8eaed] hover:bg-[#35363a]'
                    }`}
                  >
                    {tab.googleLabel}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-0.5 shrink-0 pl-1">
              <button
                type="button"
                onClick={() =>
                  onChangeSettings({ ...settings, devToolsGoogleStyle: !googleStyle })
                }
                title="Cambiar entre estilo Google DevTools y Studio"
                className="p-1.5 rounded text-[#8ab4f8] hover:bg-[#35363a] cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5" />
              </button>
              {cornerMode && (
                <button
                  type="button"
                  onClick={cycleCornerPos}
                  title="Mover a otra esquina"
                  className="p-1.5 rounded text-[#9aa0a6] hover:text-[#e8eaed] hover:bg-[#35363a] cursor-pointer"
                >
                  <CornerIcon className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onChangeSettings({ ...settings, devToolsCornerMode: !cornerMode })
                }
                title={cornerMode ? 'Expandir ventana completa' : 'Reducir a esquina'}
                className="p-1.5 rounded text-[#9aa0a6] hover:text-[#e8eaed] hover:bg-[#35363a] cursor-pointer"
              >
                {cornerMode ? (
                  <Maximize2 className="w-3.5 h-3.5" />
                ) : (
                  <Minimize2 className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={onClose}
                title="Cerrar DevTools"
                aria-label="Cerrar DevTools"
                className="p-1.5 rounded text-[#9aa0a6] hover:text-[#f28b82] hover:bg-[#35363a] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Studio DevTools Header */}
            <div
              className={`flex items-center justify-between gap-2 bg-[#091224] border-b border-slate-800 shrink-0 ${
                cornerMode ? 'px-2.5 py-1.5' : 'flex-wrap px-4 py-3 gap-3'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`${
                    cornerMode ? 'w-6 h-6 rounded-md' : 'w-9 h-9 rounded-xl'
                  } bg-cyan-500/15 border border-cyan-400/50 flex items-center justify-center text-cyan-300 shrink-0`}
                >
                  <Terminal className={cornerMode ? 'w-3.5 h-3.5' : 'w-5 h-5'} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2
                      className={`${
                        cornerMode ? 'text-xs' : 'text-sm sm:text-base'
                      } font-extrabold text-white tracking-tight truncate`}
                    >
                      {cornerMode ? 'Mini DevTools' : 'C&L Studio DevTools & Consola Maestra'}
                    </h2>
                    {!cornerMode && (
                      <>
                        <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/40 text-[10px] font-mono font-bold text-cyan-300">
                          Ctrl+Shift+D
                        </span>
                        <span className="hidden sm:inline-flex px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-mono text-emerald-300">
                          {logs.length} logs
                        </span>
                      </>
                    )}
                  </div>
                  {!cornerMode && (
                    <p className="text-[11px] text-slate-400 font-mono truncate">
                      Dict: {dictStats.loaded ? `${dictStats.baseWordsCount} lemmas` : 'cargando...'} · Auth:{' '}
                      {user ? user.email || user.uid.slice(0, 8) : 'invitado'} · Tema: {settings.studioTheme}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onChangeSettings({ ...settings, devToolsGoogleStyle: true })
                  }
                  title="Simplificar al estilo Google DevTools"
                  className={`inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 font-semibold text-slate-300 hover:text-white cursor-pointer ${
                    cornerMode ? 'p-1.5 text-[11px]' : 'px-2.5 py-1.5 text-xs'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5 text-sky-400" />
                  {!cornerMode && <span className="hidden md:inline">Google Style</span>}
                </button>
                {cornerMode && (
                  <button
                    type="button"
                    onClick={cycleCornerPos}
                    title="Cambiar esquina"
                    className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
                  >
                    <CornerIcon className="w-3.5 h-3.5 text-cyan-300" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onChangeSettings({ ...settings, devToolsCornerMode: !cornerMode })
                  }
                  title={cornerMode ? 'Expandir ventana completa' : 'Minimizar a esquina'}
                  className={`inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 font-semibold text-slate-300 hover:text-white cursor-pointer ${
                    cornerMode ? 'p-1.5 text-[11px]' : 'px-2.5 py-1.5 text-xs'
                  }`}
                >
                  {cornerMode ? (
                    <Maximize2 className="w-3.5 h-3.5 text-cyan-300" />
                  ) : (
                    <Minimize2 className="w-3.5 h-3.5 text-cyan-300" />
                  )}
                  {!cornerMode && <span className="hidden md:inline">Esquina</span>}
                </button>
                {!cornerMode && (
                  <button
                    type="button"
                    onClick={() => {
                      clearDevLogs();
                      pushDevLog('info', 'devtools', 'Registro limpiado manualmente.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                    <span className="hidden sm:inline">Limpiar consola</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className={`${
                    cornerMode ? 'p-1.5 rounded-lg' : 'w-9 h-9 rounded-lg'
                  } bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-400/50 flex items-center justify-center text-slate-300 hover:text-rose-200 cursor-pointer`}
                  aria-label="Cerrar DevTools"
                >
                  <X className={cornerMode ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
                </button>
              </div>
            </div>

            {/* Navigation Tabs */}
            <div
              className={`bg-[#080F1E] border-b border-slate-800/90 flex shrink-0 ${
                cornerMode ? 'px-2 py-1 gap-1 overflow-x-auto' : 'px-4 py-2 flex-wrap gap-1.5'
              }`}
            >
              {DEV_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1 rounded-lg font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      cornerMode ? 'px-2 py-1 text-[10px]' : 'px-3 py-1.5 text-xs gap-1.5'
                    } ${
                      active
                        ? 'bg-cyan-500 text-slate-950'
                        : 'bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-800'
                    }`}
                  >
                    <Icon className={cornerMode ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
                    <span>{cornerMode ? tab.shortLabel : tab.label}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* Content Body */}
        <div className="flex-1 overflow-hidden flex flex-col">
          {activeTab === 'consola' && (
            <div
              className={`flex-1 flex flex-col overflow-hidden ${
                googleStyle
                  ? 'gap-0'
                  : cornerMode
                    ? 'p-2 gap-1.5'
                    : 'p-3 sm:p-4 gap-3'
              }`}
            >
              {/* Filter Bar */}
              <div
                className={
                  googleStyle
                    ? 'flex flex-wrap items-center justify-between gap-1.5 px-2 py-1 bg-[#202124] border-b border-[#3c4043] text-[11px] shrink-0'
                    : 'flex flex-wrap items-center justify-between gap-1.5 shrink-0'
                }
              >
                <div className="flex flex-wrap items-center gap-1">
                  {googleStyle && (
                    <button
                      type="button"
                      onClick={() => {
                        clearDevLogs();
                        pushDevLog('info', 'console', 'Console was cleared');
                      }}
                      title="Clear console"
                      className="p-1 rounded hover:bg-[#35363a] text-[#9aa0a6] hover:text-[#e8eaed] cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {(['all', 'log', 'info', 'warn', 'error', 'net'] as const)
                    .filter((lvl) => !(cornerMode && lvl === 'log'))
                    .map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setLogFilter(lvl)}
                        className={
                          googleStyle
                            ? `px-1.5 py-0.5 rounded text-[10px] font-mono cursor-pointer ${
                                logFilter === lvl
                                  ? 'bg-[#3c4043] text-[#8ab4f8] font-semibold'
                                  : 'text-[#9aa0a6] hover:bg-[#292a2d] hover:text-[#e8eaed]'
                              }`
                            : `${
                                cornerMode ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
                              } rounded-md font-mono font-bold uppercase cursor-pointer ${
                                logFilter === lvl
                                  ? 'bg-cyan-500 text-slate-950'
                                  : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                              }`
                        }
                      >
                        {lvl}
                      </button>
                    ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="relative">
                    <Search
                      className={`${
                        googleStyle ? 'w-3 h-3 text-[#9aa0a6] left-2' : 'w-3.5 h-3.5 text-slate-400 left-2.5'
                      } absolute top-1/2 -translate-y-1/2`}
                    />
                    <input
                      type="text"
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      placeholder={googleStyle ? 'Filter' : 'Filtrar logs...'}
                      className={
                        googleStyle
                          ? `pl-6 pr-2 py-0.5 rounded bg-[#202124] border border-[#3c4043] focus:border-[#8ab4f8] text-[11px] font-mono text-[#e8eaed] placeholder:text-[#9aa0a6] focus:outline-none ${
                              cornerMode ? 'w-24' : 'w-36 sm:w-48'
                            }`
                          : `pl-8 pr-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 ${
                              cornerMode ? 'w-24 text-[11px]' : 'w-40 sm:w-56 py-1.5'
                            }`
                      }
                    />
                  </div>
                  {!cornerMode && (
                    <label
                      className={`inline-flex items-center gap-1 text-[11px] font-mono cursor-pointer ${
                        googleStyle ? 'text-[#9aa0a6]' : 'text-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={autoScroll}
                        onChange={(e) => setAutoScroll(e.target.checked)}
                        className={googleStyle ? 'accent-[#8ab4f8]' : 'accent-cyan-400'}
                      />
                      Auto-scroll
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const text = filteredLogs
                        .map(
                          (l) =>
                            `[${formatTime(l.timestamp)}] [${l.level.toUpperCase()}] [${l.source}] ${l.message}`,
                        )
                        .join('\n');
                      void navigator.clipboard?.writeText(text);
                      setCopiedFlag(true);
                      window.setTimeout(() => setCopiedFlag(false), 1600);
                    }}
                    title="Copiar logs"
                    className={
                      googleStyle
                        ? 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[#35363a] text-[10px] font-mono text-[#9aa0a6] hover:text-[#e8eaed] cursor-pointer'
                        : 'inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono text-cyan-300 cursor-pointer'
                    }
                  >
                    {copiedFlag ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {!cornerMode && <span>{copiedFlag ? 'Copiado' : 'Copiar'}</span>}
                  </button>
                </div>
              </div>

              {/* Log Stream */}
              <div
                className={
                  googleStyle
                    ? 'flex-1 overflow-y-auto bg-[#202124] divide-y divide-[#2d2e30] font-mono text-[11.5px]'
                    : `flex-1 overflow-y-auto bg-[#030711] border border-slate-800 rounded-xl font-mono text-[11px] ${
                        cornerMode ? 'p-1.5 space-y-1' : 'p-2.5 space-y-1'
                      }`
                }
              >
                {filteredLogs.length === 0 ? (
                  <div
                    className={`py-8 text-center ${
                      googleStyle ? 'text-[#9aa0a6]' : 'text-slate-500'
                    }`}
                  >
                    No hay entradas que coincidan con el filtro.
                  </div>
                ) : (
                  filteredLogs.map((item) => {
                    if (googleStyle) {
                      const chromeRowClass =
                        item.level === 'error'
                          ? 'bg-[#290000]/80 text-[#f28b82]'
                          : item.level === 'warn'
                            ? 'bg-[#332b00]/75 text-[#fdd663]'
                            : item.level === 'net'
                              ? 'text-[#81c995]'
                              : item.level === 'info'
                                ? 'text-[#e8eaed]'
                                : 'text-[#bdc1c6]';
                      return (
                        <div
                          key={item.id}
                          className={`px-2.5 py-1 ${chromeRowClass} flex items-start gap-2 break-all leading-snug`}
                        >
                          {!cornerMode && (
                            <span className="text-[#7f858b] shrink-0 text-[10.5px]">
                              {formatTime(item.timestamp)}
                            </span>
                          )}
                          <span className="text-[#8ab4f8]/80 shrink-0">{item.source}:</span>
                          <span className="whitespace-pre-wrap flex-1">{item.message}</span>
                        </div>
                      );
                    }

                    const colorClass =
                      item.level === 'error'
                        ? 'text-rose-300 bg-rose-950/35 border-rose-500/30'
                        : item.level === 'warn'
                          ? 'text-amber-300 bg-amber-950/25 border-amber-500/25'
                          : item.level === 'net'
                            ? 'text-emerald-300 bg-emerald-950/25 border-emerald-500/25'
                            : item.level === 'info'
                              ? 'text-cyan-200 bg-cyan-950/20 border-cyan-500/20'
                              : 'text-slate-300 bg-slate-900/40 border-slate-800/60';
                    return (
                      <div
                        key={item.id}
                        className={`px-2 py-1 rounded border ${colorClass} flex items-start gap-2 break-all`}
                      >
                        {!cornerMode && (
                          <span className="text-slate-500 shrink-0">{formatTime(item.timestamp)}</span>
                        )}
                        <span className="uppercase font-bold shrink-0">[{item.level}]</span>
                        <span className="text-slate-400 shrink-0">{item.source}:</span>
                        <span className="whitespace-pre-wrap">{item.message}</span>
                      </div>
                    );
                  })
                )}
                <div ref={logsEndRef} />
              </div>

              {/* Quick Command Snippets (hidden in simplified Google DevTools & corner mode) */}
              {!googleStyle && !cornerMode && (
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'help',
                    'help records',
                    'records.show',
                    'records.preset campeon',
                    'status',
                    'word MURCIELAGO',
                    'solve cifras 742 100,75,8,4,2,1',
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => void runCliCommand(sample)}
                      className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-cyan-300 cursor-pointer"
                    >
                      $ {sample}
                    </button>
                  ))}
                </div>
              )}

              {/* CLI Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const val = cliInput;
                  setCliInput('');
                  void runCliCommand(val);
                }}
                className={
                  googleStyle
                    ? 'flex items-center gap-2 bg-[#202124] border-t border-[#3c4043] px-2.5 py-1.5 shrink-0'
                    : `flex items-center gap-2 bg-[#030711] border border-cyan-500/40 rounded-xl shrink-0 ${
                        cornerMode ? 'px-2.5 py-1.5' : 'px-3 py-2'
                      }`
                }
              >
                <span
                  className={
                    googleStyle
                      ? 'text-[#8ab4f8] font-mono font-bold text-xs'
                      : 'text-cyan-400 font-mono font-bold text-sm'
                  }
                >
                  {googleStyle ? '>' : '>_'}
                </span>
                <input
                  ref={cliInputRef}
                  type="text"
                  value={cliInput}
                  onChange={(e) => setCliInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowUp' && cliHistory.length > 0) {
                      e.preventDefault();
                      const nextIdx = Math.min(cliHistory.length - 1, cliHistIdx + 1);
                      setCliHistIdx(nextIdx);
                      setCliInput(cliHistory[nextIdx]);
                    } else if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      if (cliHistIdx <= 0) {
                        setCliHistIdx(-1);
                        setCliInput('');
                      } else {
                        const nextIdx = cliHistIdx - 1;
                        setCliHistIdx(nextIdx);
                        setCliInput(cliHistory[nextIdx]);
                      }
                    }
                  }}
                  placeholder={
                    googleStyle || cornerMode
                      ? 'help | records.show | status...'
                      : 'Comando CLI (ej: "help", "records.show", "solve cifras 853 100,50,7,5,3,2")'
                  }
                  className={
                    googleStyle
                      ? 'flex-1 bg-transparent text-[11.5px] font-mono text-[#e8eaed] placeholder:text-[#7f858b] focus:outline-none min-w-0'
                      : 'flex-1 bg-transparent text-xs sm:text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none min-w-0'
                  }
                />
                {!googleStyle && (
                  <button
                    type="submit"
                    className={`${
                      cornerMode ? 'px-2 py-1 text-[10px]' : 'px-3 py-1 text-xs'
                    } rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-bold cursor-pointer`}
                  >
                    {cornerMode ? 'Run' : 'Ejecutar'}
                  </button>
                )}
              </form>
            </div>
          )}

          {activeTab === 'simulador' && (
            <div className={`flex-1 overflow-y-auto ${bodyPadClass}`}>
              {/* Quick Navigation */}
              <div className={cardClass}>
                <div
                  className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                    googleStyle ? 'text-[#8ab4f8]' : 'text-cyan-300'
                  }`}
                >
                  <Gamepad2 className="w-4 h-4" />
                  <span>Teletransporte instantáneo de vistas</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'plato', label: 'Inicio / Plató' },
                      { id: 'multijugador', label: 'Salas PIN (Kahoot)' },
                      { id: 'diario', label: 'Reto Diario' },
                      { id: 'desafios', label: 'Desafíos' },
                      { id: 'diccionario', label: 'Diccionario' },
                      { id: 'estadisticas', label: 'Récords' },
                    ] as { id: DevNavTab; label: string }[]
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        onJumpPage('lobby');
                        onJumpTab(t.id);
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-cyan-500 hover:text-slate-950 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
                    >
                      {t.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      onJumpPage('modes');
                      onClose();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500 hover:text-slate-950 border border-amber-400/40 text-xs font-bold text-amber-200 cursor-pointer"
                  >
                    Selector de Modos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onJumpPage('game');
                      onClose();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500 hover:text-slate-950 border border-emerald-400/40 text-xs font-bold text-emerald-200 cursor-pointer"
                  >
                    Entrar a Partida Ya
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onReplayIntro();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500 hover:text-white border border-violet-400/40 text-xs font-bold text-violet-200 cursor-pointer"
                  >
                    Reproducir Intro Cifras y Letras
                  </button>
                </div>
              </div>

              {/* Stats & Achievements Mutator */}
              <div className={cardClass}>
                <div
                  className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                    googleStyle ? 'text-[#fdd663]' : 'text-amber-300'
                  }`}
                >
                  <Flame className="w-4 h-4" />
                  <span>Manipulador de Estadísticas &amp; Logros</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      injectStats({ totalPoints: stats.totalPoints + 100 }, '+100 puntos inyectados')
                    }
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-cyan-300 cursor-pointer"
                  >
                    +100 Puntos
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      injectStats({ totalPoints: stats.totalPoints + 1000 }, '+1000 puntos inyectados')
                    }
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-cyan-300 cursor-pointer"
                  >
                    +1000 Puntos
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      injectStats(
                        { exactCifrasCount: stats.exactCifrasCount + 5 },
                        '+5 cifras exactas',
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-emerald-300 cursor-pointer"
                  >
                    +5 Exactos
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      injectStats(
                        {
                          currentStreak: stats.currentStreak + 5,
                          bestStreak: Math.max(stats.bestStreak, stats.currentStreak + 5),
                        },
                        '+5 racha',
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-amber-300 cursor-pointer"
                  >
                    +5 Racha
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      injectStats(
                        { unlockedAchievements: ACHIEVEMENTS.map((a) => a.id) },
                        'Todos los logros desbloqueados',
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-xs font-bold text-amber-200 cursor-pointer"
                  >
                    <Award className="w-3.5 h-3.5" />
                    <span>Desbloquear todos los logros</span>
                  </button>
                  {onTestAchievementToast && (
                    <button
                      type="button"
                      onClick={onTestAchievementToast}
                      className="px-3 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/40 text-xs font-bold text-violet-200 cursor-pointer"
                    >
                      Probar Toast Logro
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const clean = resetPlayerStats();
                      onChangeStats(clean);
                      pushDevLog('warn', 'dev.stats', 'Estadísticas reseteadas.');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-bold text-rose-200 cursor-pointer"
                  >
                    Resetear Stats
                  </button>
                </div>
              </div>

              {/* Instant Solvers Grid */}
              <div className={`grid grid-cols-1 ${cornerMode ? '' : 'lg:grid-cols-2'} gap-3`}>
                <div className={cardClass}>
                  <div className="flex items-center justify-between">
                    <div
                      className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                        googleStyle ? 'text-[#8ab4f8]' : 'text-cyan-300'
                      }`}
                    >
                      <Calculator className="w-4 h-4" />
                      <span>Solver instantáneo de Cifras</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRandomSimCifras}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-slate-300 cursor-pointer"
                    >
                      Generar azar
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={simTarget}
                      onChange={(e) => setSimTarget(e.target.value)}
                      placeholder="Objetivo"
                      className="w-20 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                    />
                    <input
                      type="text"
                      value={simNumbers}
                      onChange={(e) => setSimNumbers(e.target.value)}
                      placeholder="100, 75, 8, 4, 2, 1"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                    />
                    <button
                      type="button"
                      onClick={handleSolveSimCifras}
                      className={
                        googleStyle
                          ? 'px-3 py-1.5 rounded bg-[#8ab4f8] hover:bg-[#aecbfa] text-[#202124] text-xs font-bold cursor-pointer'
                          : 'px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer'
                      }
                    >
                      Resolver
                    </button>
                  </div>
                  {simCifrasResult && <pre className={preClass}>{simCifrasResult}</pre>}
                </div>

                <div className={cardClass}>
                  <div className="flex items-center justify-between">
                    <div
                      className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                        googleStyle ? 'text-[#fdd663]' : 'text-amber-300'
                      }`}
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Solver &amp; Juez de Letras</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const rack = dictionaryEngine.generateLetrasRack(
                          settings.defaultVowelsCount || 4,
                        );
                        setSimRack(rack.join(','));
                      }}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-slate-300 cursor-pointer"
                    >
                      Atril azar
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={simRack}
                      onChange={(e) => setSimRack(e.target.value)}
                      placeholder="Letras (ej: C,A,M,I,S,E,T,A,S,R)"
                      className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                    />
                    <input
                      type="text"
                      value={simWordTest}
                      onChange={(e) => setSimWordTest(e.target.value)}
                      placeholder="Palabra a validar"
                      className="w-32 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSolveSimLetras()}
                      className={
                        googleStyle
                          ? 'px-3 py-1.5 rounded bg-[#fdd663] hover:bg-[#fde293] text-[#202124] text-xs font-bold cursor-pointer'
                          : 'px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer'
                      }
                    >
                      Analizar
                    </button>
                  </div>
                  {simLetrasResult && <pre className={preClass}>{simLetrasResult}</pre>}
                </div>
              </div>

              {/* Full Soundboard */}
              <div className={cardClass}>
                <div
                  className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                    googleStyle ? 'text-[#81c995]' : 'text-emerald-300'
                  }`}
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Caja de Ritmos y Efectos completos ({SOUND_FX_ALL.length} SFX)</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SOUND_FX_ALL.map((fx) => (
                    <button
                      key={fx}
                      type="button"
                      onClick={() => soundEngine.play(fx)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-mono text-cyan-200 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      <span>{fx}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'flags' && (
            <div className={`flex-1 overflow-y-auto ${bodyPadClass}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={flagSearch}
                    onChange={(e) => setFlagSearch(e.target.value)}
                    placeholder={
                      googleStyle
                        ? 'Search flags'
                        : 'Buscar flag en AppSettings (ej: multiplayer, blur, timer, dev...)'
                    }
                    className={
                      googleStyle
                        ? 'w-full pl-9 pr-3 py-1.5 rounded bg-[#292a2d] border border-[#3c4043] focus:border-[#8ab4f8] text-xs font-mono text-[#e8eaed] focus:outline-none'
                        : 'w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-slate-100'
                    }
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onChangeSettings({ ...DEFAULT_SETTINGS });
                    setJsonStatus('Todos los flags restaurados a DEFAULT_SETTINGS.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs font-bold text-amber-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Flags</span>
                </button>
              </div>

              <div
                className={
                  googleStyle
                    ? 'bg-[#202124] border border-[#3c4043] rounded overflow-hidden divide-y divide-[#2d2e30]'
                    : 'bg-[#030711] border border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-800/80'
                }
              >
                {settingEntries.map((key) => {
                  const val = settings[key];
                  return (
                    <div
                      key={key}
                      className={`flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs font-mono ${
                        googleStyle ? 'hover:bg-[#292a2d]' : 'hover:bg-slate-900/50'
                      }`}
                    >
                      <span className={googleStyle ? 'text-[#8ab4f8] font-medium' : 'text-cyan-300 font-semibold'}>
                        {key}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-slate-500 uppercase">
                          {typeof val}
                        </span>
                        {typeof val === 'boolean' ? (
                          <button
                            type="button"
                            onClick={() =>
                              onChangeSettings({
                                ...settings,
                                [key]: !val,
                              })
                            }
                            className={`px-3 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                              val
                                ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                                : 'bg-slate-800 text-slate-400 border border-slate-700'
                            }`}
                          >
                            {val ? 'TRUE' : 'FALSE'}
                          </button>
                        ) : typeof val === 'number' ? (
                          <input
                            type="number"
                            step={key === 'volume' || key === 'speechRate' ? '0.05' : '1'}
                            value={val}
                            onChange={(e) => {
                              const n = Number(e.target.value);
                              if (!Number.isFinite(n)) return;
                              onChangeSettings({
                                ...settings,
                                [key]: n,
                              });
                            }}
                            className="w-24 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-amber-300 text-right"
                          />
                        ) : (
                          <input
                            type="text"
                            value={String(val)}
                            onChange={(e) =>
                              onChangeSettings({
                                ...settings,
                                [key]: e.target.value,
                              } as AppSettings)
                            }
                            className="w-36 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-violet-300"
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Raw AppSettings JSON Patcher */}
              <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-200 font-mono">
                    Editor JSON directo de AppSettings
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        const parsed = JSON.parse(rawSettingsJson) as Partial<AppSettings>;
                        onChangeSettings({ ...DEFAULT_SETTINGS, ...settings, ...parsed });
                        setJsonStatus('JSON aplicado correctamente.');
                        pushDevLog('info', 'flags', 'AppSettings parchado vía JSON directo.');
                      } catch (err) {
                        setJsonStatus(`Error de sintaxis JSON: ${String(err)}`);
                      }
                    }}
                    className="px-3 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    Aplicar JSON
                  </button>
                </div>
                <textarea
                  rows={8}
                  value={rawSettingsJson}
                  onChange={(e) => setRawSettingsJson(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-[#030711] border border-slate-700 text-[11px] font-mono text-cyan-200 focus:outline-none focus:border-cyan-400"
                />
                {jsonStatus && <div className="text-[11px] font-mono text-amber-300">{jsonStatus}</div>}
              </div>
            </div>
          )}

          {activeTab === 'red' && (
            <div className={`flex-1 overflow-y-auto ${bodyPadClass}`}>
              <div className={`grid grid-cols-1 ${cornerMode ? '' : 'md:grid-cols-2'} gap-3`}>
                <div className={cardClass}>
                  <div
                    className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                      googleStyle ? 'text-[#8ab4f8]' : 'text-cyan-300'
                    }`}
                  >
                    <Globe className="w-4 h-4" />
                    <span>Auth &amp; Servicio Multijugador</span>
                  </div>
                  <div className={preClass}>
                    <div>Motor Auth: <span className={googleStyle ? 'text-[#8ab4f8]' : 'text-cyan-300'}>cl-studio-native (Express + scrypt)</span></div>
                    <div>Motor Salas: <span className={googleStyle ? 'text-[#81c995]' : 'text-emerald-300'}>cl-sse-realtime (SSE)</span></div>
                    <div>UID: <span className={googleStyle ? 'text-[#81c995]' : 'text-emerald-300'}>{user?.uid ?? 'null'}</span></div>
                    <div>Proveedor: <span className={googleStyle ? 'text-[#fdd663]' : 'text-amber-300'}>{user?.provider ?? 'ninguno'}</span></div>
                    <div>Nombre perfil: <span>{profile?.displayName ?? '—'}</span></div>
                    <div>Conexión: <span className={navigator.onLine ? 'text-emerald-400' : 'text-rose-400'}>{navigator.onLine ? 'ONLINE' : 'OFFLINE'}</span></div>
                  </div>
                </div>

                <div className={cardClass}>
                  <div className="flex items-center justify-between">
                    <div
                      className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                        googleStyle ? 'text-[#81c995]' : 'text-emerald-300'
                      }`}
                    >
                      <Activity className="w-4 h-4" />
                      <span>Test Backend (/api/health &amp; Gemini)</span>
                    </div>
                    <button
                      type="button"
                      disabled={pinging}
                      onClick={() => void handleTestNetwork()}
                      className={
                        googleStyle
                          ? 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#8ab4f8] hover:bg-[#aecbfa] disabled:opacity-50 text-[#202124] text-xs font-bold cursor-pointer'
                          : 'inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer'
                      }
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>{pinging ? 'Probando...' : 'Lanzar Ping'}</span>
                    </button>
                  </div>
                  <pre className={`${preClass} min-h-[90px]`}>
                    {apiPingResult ?? 'Pulsa "Lanzar Ping" para medir latencia de /api/health y /api/verify-word.'}
                  </pre>
                </div>
              </div>

              <div className={cardClass}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    className={`text-xs font-bold uppercase tracking-wider ${
                      googleStyle ? 'text-[#fdd663]' : 'text-amber-300'
                    }`}
                  >
                    Service Workers y Cache Storage ({cacheNames.length} cachés)
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void refreshSwAndCache()}
                      className={
                        googleStyle
                          ? 'inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#35363a] hover:bg-[#3c4043] text-xs font-medium text-[#e8eaed] cursor-pointer'
                          : 'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer'
                      }
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Refrescar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePurgeCachesAndSw()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-bold text-rose-200 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Purgar Cachés y SW</span>
                    </button>
                  </div>
                </div>
                <div className={preClass}>
                  {swInfo.map((line, idx) => (
                    <div key={idx}>{line}</div>
                  ))}
                  {cacheNames.length > 0 && (
                    <div className="pt-2 text-amber-300">Cachés activas: {cacheNames.join(', ')}</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'storage' && (
            <div className={`flex-1 overflow-y-auto ${bodyPadClass}`}>
              <div className={`grid grid-cols-1 ${cornerMode ? '' : 'lg:grid-cols-3'} gap-3`}>
                <div className={cardClass}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-cyan-300 font-mono">
                      localStorage ({storageKeys.length} claves)
                    </span>
                    <button
                      type="button"
                      onClick={refreshStorageKeys}
                      className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1 max-h-64 overflow-y-auto">
                    {storageKeys.map((item) => (
                      <div
                        key={item.key}
                        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-mono cursor-pointer ${
                          selectedStorageKey === item.key
                            ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-200'
                            : 'bg-slate-950/60 hover:bg-slate-800 text-slate-300 border border-slate-800'
                        }`}
                        onClick={() => {
                          setSelectedStorageKey(item.key);
                          setSelectedStorageValue(localStorage.getItem(item.key) ?? '');
                        }}
                      >
                        <span className="truncate">{item.key}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] text-slate-500">{item.bytes}B</span>
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              localStorage.removeItem(item.key);
                              if (selectedStorageKey === item.key) {
                                setSelectedStorageKey(null);
                                setSelectedStorageValue('');
                              }
                              refreshStorageKeys();
                            }}
                            className="text-rose-400 hover:text-rose-300"
                            title="Borrar clave"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className={`${cornerMode ? '' : 'lg:col-span-2'} ${cardClass}`}>
                  <div
                    className={`text-xs font-bold font-mono ${
                      googleStyle ? 'text-[#8ab4f8]' : 'text-amber-300'
                    }`}
                  >
                    {selectedStorageKey
                      ? `Contenido de "${selectedStorageKey}"`
                      : 'PlayerStats y DictionaryStats en vivo'}
                  </div>
                  <pre className={`${preClass} max-h-72 overflow-auto`}>
                    {selectedStorageKey
                      ? (() => {
                          try {
                            return JSON.stringify(JSON.parse(selectedStorageValue), null, 2);
                          } catch {
                            return selectedStorageValue;
                          }
                        })()
                      : JSON.stringify({ dictStats, stats }, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
