import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Award,
  Bug,
  Check,
  Calculator,
  Copy,
  Database,
  Flame,
  Gamepad2,
  Globe,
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
  DEFAULT_SETTINGS,
  evaluateAchievements,
  type PlayerStats,
  resetPlayerStats,
  saveStats,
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

const DEV_TABS: { id: DevTabId; label: string; icon: typeof Terminal }[] = [
  { id: 'consola', label: 'Consola & CLI', icon: Terminal },
  { id: 'simulador', label: 'Estado & Solvers', icon: Bug },
  { id: 'flags', label: 'Matriz Flags (about:config)', icon: Sliders },
  { id: 'red', label: 'Red, Firebase & SW', icon: Wifi },
  { id: 'storage', label: 'Storage & JSON', icon: Database },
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

      if (lower === 'help' || lower === '?') {
        pushDevLog(
          'info',
          'cli',
          'Comandos: help | status | clear | health | word <PALABRA> | solve cifras <obj> <n1,n2,...> | solve letras <L1,L2,...> | sound <fx> | stats.add <pts> | settings.reset | close',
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

      if (parts[0]?.toLowerCase() === 'stats.add') {
        const pts = Number(parts[1] ?? 100);
        if (!Number.isFinite(pts)) {
          pushDevLog('error', 'cli', 'Uso: stats.add <numero>');
          return;
        }
        const { updated } = evaluateAchievements({
          ...stats,
          totalPoints: Math.max(0, stats.totalPoints + Math.round(pts)),
        });
        saveStats(updated);
        onChangeStats(updated);
        pushDevLog('info', 'cli', `Puntos actualizados: totalPoints=${updated.totalPoints}`);
        return;
      }

      if (parts[0]?.toLowerCase() === 'sound') {
        const fx = (parts[1] ?? 'exact') as SoundEffectType;
        if (!SOUND_FX_ALL.includes(fx)) {
          pushDevLog('error', 'cli', `Efecto inválido. Disponibles: ${SOUND_FX_ALL.join(', ')}`);
          return;
        }
        soundEngine.play(fx);
        pushDevLog('info', 'cli', `Reproduciendo SFX "${fx}"`);
        return;
      }

      if (parts[0]?.toLowerCase() === 'word' && parts[1]) {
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

      if (parts[0]?.toLowerCase() === 'solve' && parts[1]?.toLowerCase() === 'cifras') {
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

      if (parts[0]?.toLowerCase() === 'solve' && parts[1]?.toLowerCase() === 'letras') {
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
    [dictStats, isVerified, onChangeSettings, onChangeStats, onClose, stats, user],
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

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl h-[92vh] flex flex-col bg-[#060B16] border border-cyan-500/45 rounded-2xl shadow-[0_0_60px_rgba(6,182,212,0.22)] overflow-hidden font-sans"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top DevTools Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#091224] border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/50 flex items-center justify-center text-cyan-300">
              <Terminal className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-extrabold text-white tracking-tight">
                  C&amp;L Studio DevTools &amp; Consola Maestra
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/40 text-[10px] font-mono font-bold text-cyan-300">
                  Ctrl+Shift+D
                </span>
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-mono text-emerald-300">
                  {logs.length} logs
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-mono">
                Dict: {dictStats.loaded ? `${dictStats.baseWordsCount} lemmas` : 'cargando...'} · Auth:{' '}
                {user ? user.email || user.uid.slice(0, 8) : 'invitado'} · Tema: {settings.studioTheme}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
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
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-400/50 flex items-center justify-center text-slate-300 hover:text-rose-200 cursor-pointer"
              aria-label="Cerrar DevTools"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 py-2 bg-[#080F1E] border-b border-slate-800/90 flex flex-wrap gap-1.5">
          {DEV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-hidden flex flex-col">
          {activeTab === 'consola' && (
            <div className="flex-1 flex flex-col overflow-hidden p-3 sm:p-4 gap-3">
              {/* Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {(['all', 'log', 'info', 'warn', 'error', 'net'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setLogFilter(lvl)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-bold uppercase cursor-pointer ${
                        logFilter === lvl
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      placeholder="Filtrar logs..."
                      className="pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-slate-100 placeholder:text-slate-500 w-44 sm:w-56 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoScroll}
                      onChange={(e) => setAutoScroll(e.target.checked)}
                      className="accent-cyan-400"
                    />
                    Auto-scroll
                  </label>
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
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono text-cyan-300 cursor-pointer"
                  >
                    {copiedFlag ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedFlag ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              </div>

              {/* Log Stream */}
              <div className="flex-1 overflow-y-auto bg-[#030711] border border-slate-800 rounded-xl p-2.5 font-mono text-[11px] space-y-1">
                {filteredLogs.length === 0 ? (
                  <div className="text-slate-500 py-8 text-center">
                    No hay entradas que coincidan con el filtro.
                  </div>
                ) : (
                  filteredLogs.map((item) => {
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
                        <span className="text-slate-500 shrink-0">{formatTime(item.timestamp)}</span>
                        <span className="uppercase font-bold shrink-0 w-10">[{item.level}]</span>
                        <span className="text-slate-400 shrink-0">{item.source}:</span>
                        <span className="whitespace-pre-wrap">{item.message}</span>
                      </div>
                    );
                  })
                )}
                <div ref={logsEndRef} />
              </div>

              {/* Quick Command Snippets */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  'help',
                  'status',
                  'health',
                  'word MURCIELAGO',
                  'solve cifras 742 100,75,8,4,2,1',
                  'solve letras CAMISETAS',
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

              {/* CLI Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const val = cliInput;
                  setCliInput('');
                  void runCliCommand(val);
                }}
                className="flex items-center gap-2 bg-[#030711] border border-cyan-500/40 rounded-xl px-3 py-2"
              >
                <span className="text-cyan-400 font-mono font-bold text-sm">&gt;_</span>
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
                  placeholder='Comando CLI (ej: "help", "solve cifras 853 100,50,7,5,3,2", "word PLATINO")'
                  className="flex-1 bg-transparent text-xs sm:text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-3 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-bold text-xs cursor-pointer"
                >
                  Ejecutar
                </button>
              </form>
            </div>
          )}

          {activeTab === 'simulador' && (
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Quick Navigation */}
              <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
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
                    Reproducir Intro CYL2
                  </button>
                </div>
              </div>

              {/* Stats & Achievements Mutator */}
              <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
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
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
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
                      className="w-24 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                    />
                    <input
                      type="text"
                      value={simNumbers}
                      onChange={(e) => setSimNumbers(e.target.value)}
                      placeholder="100, 75, 8, 4, 2, 1"
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                    />
                    <button
                      type="button"
                      onClick={handleSolveSimCifras}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      Resolver
                    </button>
                  </div>
                  {simCifrasResult && (
                    <pre className="p-2.5 rounded-lg bg-[#030711] border border-slate-800 text-[11px] font-mono text-emerald-300 whitespace-pre-wrap">
                      {simCifrasResult}
                    </pre>
                  )}
                </div>

                <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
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
                      className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                    />
                    <input
                      type="text"
                      value={simWordTest}
                      onChange={(e) => setSimWordTest(e.target.value)}
                      placeholder="Palabra a validar"
                      className="w-36 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSolveSimLetras()}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      Analizar
                    </button>
                  </div>
                  {simLetrasResult && (
                    <pre className="p-2.5 rounded-lg bg-[#030711] border border-slate-800 text-[11px] font-mono text-amber-200 whitespace-pre-wrap">
                      {simLetrasResult}
                    </pre>
                  )}
                </div>
              </div>

              {/* Full Soundboard */}
              <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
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
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={flagSearch}
                    onChange={(e) => setFlagSearch(e.target.value)}
                    placeholder="Buscar flag en AppSettings (ej: multiplayer, blur, timer, dev...)"
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-slate-100"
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

              <div className="bg-[#030711] border border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-800/80">
                {settingEntries.map((key) => {
                  const val = settings[key];
                  return (
                    <div
                      key={key}
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2 hover:bg-slate-900/50 text-xs font-mono"
                    >
                      <span className="text-cyan-300 font-semibold">{key}</span>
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
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                    <Globe className="w-4 h-4" />
                    <span>Auth &amp; Servicio Multijugador (Sin MFA)</span>
                  </div>
                  <div className="text-xs font-mono space-y-1 text-slate-300 bg-[#030711] border border-slate-800 rounded-lg p-3">
                    <div>Motor Auth: <span className="text-cyan-300">cl-studio-native (Express + scrypt)</span></div>
                    <div>Motor Salas: <span className="text-emerald-300">cl-sse-realtime (SSE)</span></div>
                    <div>UID: <span className="text-emerald-300">{user?.uid ?? 'null'}</span></div>
                    <div>Proveedor: <span className="text-amber-300">{user?.provider ?? 'ninguno'}</span></div>
                    <div>Nombre perfil: <span className="text-slate-200">{profile?.displayName ?? '—'}</span></div>
                    <div>Conexión: <span className={navigator.onLine ? 'text-emerald-400' : 'text-rose-400'}>{navigator.onLine ? 'ONLINE' : 'OFFLINE'}</span></div>
                  </div>
                </div>

                <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                      <Activity className="w-4 h-4" />
                      <span>Test Backend (/api/health &amp; Gemini)</span>
                    </div>
                    <button
                      type="button"
                      disabled={pinging}
                      onClick={() => void handleTestNetwork()}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>{pinging ? 'Probando...' : 'Lanzar Ping'}</span>
                    </button>
                  </div>
                  <pre className="p-3 rounded-lg bg-[#030711] border border-slate-800 text-[11px] font-mono text-emerald-300 whitespace-pre-wrap min-h-[100px]">
                    {apiPingResult ?? 'Pulsa "Lanzar Ping" para medir latencia de /api/health y /api/verify-word.'}
                  </pre>
                </div>
              </div>

              <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Service Workers y Cache Storage ({cacheNames.length} cachés)
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void refreshSwAndCache()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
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
                <div className="bg-[#030711] border border-slate-800 rounded-lg p-3 text-[11px] font-mono text-slate-300 space-y-1">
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
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3 space-y-2">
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

                <div className="lg:col-span-2 bg-slate-900/60 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="text-xs font-bold text-amber-300 font-mono">
                    {selectedStorageKey
                      ? `Contenido de "${selectedStorageKey}"`
                      : 'PlayerStats y DictionaryStats en vivo'}
                  </div>
                  <pre className="p-3 rounded-lg bg-[#030711] border border-slate-800 text-[11px] font-mono text-slate-200 max-h-72 overflow-auto whitespace-pre-wrap">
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
