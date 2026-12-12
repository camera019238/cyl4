import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Clock,
  Link2,
  Maximize2,
  Minimize2,
  Settings,
  SlidersHorizontal,
  Volume2,
  X,
} from 'lucide-react';
import { type DictionaryStats } from '../engine/dictionary';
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
  encodePuzzleCode,
  GameArena,
  parsePuzzleCode,
  TIME_PRESETS,
} from './GameArena';

interface GamePageProps {
  initialMode: GameMode;
  onSwitchMode?: (mode: GameMode) => void;
  settings: AppSettings;
  onOpenSettings: () => void;
  onChangeVolume: (volume: number) => void;
  onChangeTimeLimit: (seconds: number, phase?: GamePhase) => void;
  dictStats: DictionaryStats;
  stats: PlayerStats;
  pendingPuzzle: SavedPuzzle | null;
  onLoadPuzzle: (puzzle: SavedPuzzle) => void;
  onClearPendingPuzzle: () => void;
  onSavePuzzle: (puzzle: SavedPuzzle) => void;
  onRecordSurvivalBest: (roundsCleared: number) => void;
  onRecordBombaBest?: (score: number) => void;
  onRecordDueloFinalWin: (won: boolean) => void;
  onRecordRound: (entry: RoundHistoryEntry) => void;
  onRecordMatchEnd: (outcome: 'win' | 'loss' | 'draw' | 'solo') => void;
  onBackToLobby: () => void;
}

const STAGE_AMBIENT_MOTES = [
  { id: 'm1', text: '100', x: '4%', y: '18%', dur: 7.2, kind: 'cyan' },
  { id: 'm2', text: 'A', x: '94%', y: '22%', dur: 6.4, kind: 'amber' },
  { id: 'm3', text: '×', x: '6%', y: '56%', dur: 8.1, kind: 'slate' },
  { id: 'm4', text: '75', x: '93%', y: '60%', dur: 7.6, kind: 'cyan' },
  { id: 'm5', text: 'L', x: '5%', y: '84%', dur: 6.8, kind: 'amber' },
  { id: 'm6', text: '=', x: '94%', y: '86%', dur: 7.9, kind: 'slate' },
];

function checkDocumentFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
  };
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export function GamePage({
  initialMode,
  onSwitchMode,
  settings,
  onOpenSettings,
  onChangeVolume,
  onChangeTimeLimit,
  dictStats,
  stats,
  pendingPuzzle,
  onLoadPuzzle,
  onClearPendingPuzzle,
  onSavePuzzle,
  onRecordSurvivalBest,
  onRecordBombaBest,
  onRecordDueloFinalWin,
  onRecordRound,
  onRecordMatchEnd,
  onBackToLobby,
}: GamePageProps) {
  const prefersReducedMotion = useReducedMotion();
  const [controlsOpen, setControlsOpen] = useState(false);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    checkDocumentFullscreen(),
  );
  const [stageInfo, setStageInfo] = useState<{
    mode: GameMode;
    phase: GamePhase;
  }>({
    mode: initialMode,
    phase:
      initialMode === 'letras' ||
      initialMode === 'la_llave' ||
      initialMode === 'ultra_hard'
        ? 'letras'
        : 'cifras',
  });
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  useEffect(() => {
    const syncFs = () => setIsFullscreen(checkDocumentFullscreen());
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  useEffect(() => {
    if (!controlsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setControlsOpen(false);
        setConfirmExitOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [controlsOpen]);

  const handleStageStateChange = useCallback(
    (next: { mode: GameMode; phase: GamePhase }) => {
      setStageInfo((prev) =>
        prev.mode === next.mode && prev.phase === next.phase ? prev : next,
      );
    },
    [],
  );

  const handleToggleFullscreen = () => {
    soundEngine.play('tick');
    try {
      const doc = document as Document & {
        webkitExitFullscreen?: () => Promise<void> | void;
        webkitFullscreenElement?: Element | null;
      };
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (typeof doc.exitFullscreen === 'function') {
          doc.exitFullscreen().catch(() => {});
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          doc.webkitExitFullscreen();
        }
      } else if (typeof el.requestFullscreen === 'function') {
        const res = el.requestFullscreen();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        el.webkitRequestFullscreen();
      }
    } catch {
      // Ignore fullscreen restrictions
    }
  };

  const handleLoadPuzzleCode = () => {
    const parsed = parsePuzzleCode(codeInput);
    if (!parsed.ok) {
      soundEngine.play('error');
      setCodeError(parsed.error);
      return;
    }
    setCodeError(null);
    setCodeInput('');
    setControlsOpen(false);
    const shareCode = encodePuzzleCode(
      parsed.phase,
      parsed.phase === 'cifras' ? parsed.target : null,
      parsed.phase === 'cifras' ? parsed.numbers : [],
      parsed.phase === 'letras' ? parsed.letters : [],
    );
    onLoadPuzzle({
      id: `code_${Date.now()}`,
      phase: parsed.phase,
      label:
        parsed.phase === 'cifras'
          ? `Código ${parsed.target}`
          : `Código ${parsed.letters.join('')}`,
      target: parsed.phase === 'cifras' ? parsed.target : undefined,
      numbers: parsed.phase === 'cifras' ? parsed.numbers : undefined,
      letters: parsed.phase === 'letras' ? parsed.letters : undefined,
      bestPossible: '-',
      shareCode,
      createdAt: Date.now(),
    });
  };

  const activeConfiguredTime =
    stageInfo.phase === 'cifras'
      ? settings.cifrasTimeLimit
      : settings.letrasTimeLimit;

  return (
    <motion.div
      key="dedicated-game-page"
      initial="hidden"
      animate="visible"
      exit="exit"
      variants={{
        hidden: { opacity: 0 },
        visible: {
          opacity: 1,
          transition: { duration: 0.35, when: 'beforeChildren' },
        },
        exit: {
          opacity: 0,
          transition: { duration: 0.42, ease: [0.4, 0, 0.2, 1] },
        },
      }}
      className={`relative h-[100dvh] flex flex-col bg-[#050A14] overflow-hidden studio-theme-${settings.studioTheme}`}
    >
      {/* Over-decorated studio backdrop: perspective floor grid + sweeping overhead spotlight cones */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 studio-floor-grid opacity-45"
      />

      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0, scale: 0.85 }}
        animate={
          prefersReducedMotion
            ? { opacity: 0.22, scale: 1 }
            : {
                opacity: [0.16, 0.28, 0.16],
                rotate: [-14, 10, -14],
                scale: 1,
              }
        }
        transition={{
          opacity: { duration: 5.5, repeat: Infinity, ease: 'easeInOut' },
          rotate: { duration: 11, repeat: Infinity, ease: 'easeInOut' },
          scale: { duration: 0.7 },
        }}
        className="pointer-events-none fixed -top-1/3 left-[10%] w-[48vw] h-[125vh] origin-top bg-gradient-to-b from-cyan-400/20 via-cyan-500/5 to-transparent blur-3xl"
      />

      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0, scale: 0.85 }}
        animate={
          prefersReducedMotion
            ? { opacity: 0.2, scale: 1 }
            : {
                opacity: [0.14, 0.25, 0.14],
                rotate: [14, -10, 14],
                scale: 1,
              }
        }
        transition={{
          opacity: { duration: 6.2, repeat: Infinity, ease: 'easeInOut' },
          rotate: { duration: 12, repeat: Infinity, ease: 'easeInOut' },
          scale: { duration: 0.7 },
        }}
        className="pointer-events-none fixed -top-1/3 right-[10%] w-[46vw] h-[125vh] origin-top bg-gradient-to-b from-amber-400/20 via-amber-500/5 to-transparent blur-3xl"
      />

      {/* Ambient radial studio glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(14,116,144,0.22)_0%,transparent_55%),radial-gradient(ellipse_at_bottom,rgba(217,119,6,0.14)_0%,transparent_52%)]"
      />

      {/* Ambient drifting stage motes */}
      {!prefersReducedMotion && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 hidden xl:block"
        >
          {STAGE_AMBIENT_MOTES.map((m) => (
            <motion.div
              key={m.id}
              style={{ left: m.x, top: m.y }}
              animate={{
                y: [0, -14, 0],
                opacity: [0.16, 0.34, 0.16],
                rotate: [-4, 5, -4],
              }}
              transition={{ duration: m.dur, repeat: Infinity, ease: 'easeInOut' }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-xl border flex items-center justify-center font-mono font-black text-xs ${
                m.kind === 'cyan'
                  ? 'border-cyan-400/20 bg-cyan-950/30 text-cyan-300/45'
                  : m.kind === 'amber'
                    ? 'border-amber-400/20 bg-amber-950/30 text-amber-300/45'
                    : 'border-white/10 bg-slate-900/30 text-slate-400/40'
              }`}
            >
              {m.text}
            </motion.div>
          ))}
        </div>
      )}

      {/* Ornamental 4-Corner Broadcast Frame Brackets */}
      <motion.div
        aria-hidden="true"
        variants={{
          hidden: { opacity: 0, scale: 1.06 },
          visible: { opacity: 1, scale: 1, transition: { duration: 0.45 } },
          exit: { opacity: 0, scale: 1.05, transition: { duration: 0.25 } },
        }}
        className="pointer-events-none fixed inset-3 z-20 hidden sm:block"
      >
        <span className="absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 border-cyan-400/40 rounded-tl-xl" />
        <span className="absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 border-amber-400/40 rounded-tr-xl" />
        <span className="absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 border-amber-400/40 rounded-bl-xl" />
        <span className="absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 border-cyan-400/40 rounded-br-xl" />
      </motion.div>

      {/* Single Top-Right Corner Button for All Plató Settings & Controls */}
      <motion.button
        type="button"
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.92 }}
        onClick={() => {
          soundEngine.play('tick');
          setConfirmExitOpen(false);
          setControlsOpen((prev) => !prev);
        }}
        aria-label={
          controlsOpen
            ? 'Cerrar ajustes del plató'
            : 'Abrir ajustes y controles del plató'
        }
        aria-expanded={controlsOpen}
        title="Ajustes del plató"
        className={`fixed top-3 right-3 sm:top-4 sm:right-4 z-50 w-11 h-11 rounded-xl border backdrop-blur-md flex items-center justify-center shadow-[0_8px_28px_rgba(2,6,23,0.72)] transition-colors cursor-pointer ${
          controlsOpen
            ? 'bg-cyan-500 border-cyan-300 text-slate-950'
            : 'bg-[#0B152A]/90 hover:bg-slate-800 border-cyan-400/45 text-cyan-300'
        }`}
      >
        {controlsOpen ? (
          <X className="w-5 h-5" />
        ) : (
          <SlidersHorizontal className="w-5 h-5" />
        )}
      </motion.button>

      {/* Corner Popup Containing All Plató Settings & Stage Controls */}
      <AnimatePresence>
        {controlsOpen && (
          <>
            <motion.div
              key="plato-controls-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => {
                setControlsOpen(false);
                setConfirmExitOpen(false);
              }}
              className="fixed inset-0 z-40 bg-slate-950/55 backdrop-blur-[2px]"
            />

            <motion.div
              key="plato-controls-popup"
              role="dialog"
              aria-label="Ajustes y controles del plató"
              initial={{ opacity: 0, y: -12, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 340, damping: 24 }}
              className="fixed top-16 right-3 sm:top-18 sm:right-4 z-50 w-[min(calc(100vw-1.5rem),22rem)] bg-[#0F1B33] border border-cyan-500/45 rounded-2xl shadow-2xl p-4 space-y-4 text-left"
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
                <span className="font-display font-extrabold text-sm text-white">
                  Controles del Plató
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setControlsOpen(false);
                    setConfirmExitOpen(false);
                  }}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Round Timer Presets */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      Tiempo en{' '}
                      {stageInfo.phase === 'cifras' ? 'Cifras' : 'Letras'}
                    </span>
                  </span>
                  {(stageInfo.mode === 'blitz' ||
                    stageInfo.mode === 'duelo_final' ||
                    stageInfo.mode === 'ronda_final' ||
                    stageInfo.mode === 'bomba_tiempo') && (
                    <span className="font-mono text-[11px] text-amber-300">
                      Fijo (
                      {stageInfo.mode === 'blitz'
                        ? '30s'
                        : stageInfo.mode === 'duelo_final'
                          ? '35s'
                          : stageInfo.mode === 'bomba_tiempo'
                            ? 'Bomba'
                            : '45s'}
                      )
                    </span>
                  )}
                </div>

                {stageInfo.mode !== 'blitz' &&
                  stageInfo.mode !== 'duelo_final' &&
                  stageInfo.mode !== 'ronda_final' &&
                  stageInfo.mode !== 'bomba_tiempo' && (
                    <div className="grid grid-cols-6 gap-1 bg-slate-950/85 p-1 rounded-xl border border-slate-800">
                      {TIME_PRESETS.map((tp) => (
                        <button
                          key={tp.v}
                          type="button"
                          onClick={() => {
                            soundEngine.play('tick');
                            onChangeTimeLimit(tp.v, stageInfo.phase);
                          }}
                          className={`min-h-[36px] rounded-lg text-xs font-bold tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
                            activeConfiguredTime === tp.v
                              ? 'bg-amber-500 text-slate-950'
                              : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                          }`}
                        >
                          {tp.label}
                        </button>
                      ))}
                    </div>
                  )}
              </div>

              {/* Quick Audio Volume */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Volumen</span>
                  </span>
                  <span className="font-mono tabular-nums text-cyan-300">
                    {Math.round(Math.max(0.2, settings.volume) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  value={Math.round(Math.max(0.2, settings.volume) * 100)}
                  onChange={(e) =>
                    onChangeVolume(Number(e.target.value) / 100)
                  }
                  aria-label="Volumen de audio"
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>

              {/* Load Puzzle Code */}
              <div className="space-y-1.5">
                <label
                  htmlFor="plato-code-input"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300"
                >
                  <Link2 className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Cargar código de prueba</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="plato-code-input"
                    type="text"
                    value={codeInput}
                    onChange={(e) => {
                      setCodeInput(e.target.value);
                      if (codeError) setCodeError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleLoadPuzzleCode();
                      }
                    }}
                    placeholder="CL-C:847:25,50... o CL-L:..."
                    className="flex-1 min-w-0 min-h-[38px] px-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 outline-none font-mono text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={handleLoadPuzzleCode}
                    className="min-h-[38px] px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Cargar
                  </button>
                </div>
                {codeError && (
                  <p className="text-[11px] text-rose-400 font-medium">
                    {codeError}
                  </p>
                )}
              </div>

              {/* Fullscreen, Full Settings Modal & Exit */}
              <div className="pt-2 border-t border-slate-800 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  className="w-full min-h-[40px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-100 text-xs font-bold flex items-center justify-between gap-2 whitespace-nowrap cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    {isFullscreen ? (
                      <Minimize2 className="w-4 h-4 text-cyan-400" />
                    ) : (
                      <Maximize2 className="w-4 h-4 text-cyan-400" />
                    )}
                    <span>
                      {isFullscreen
                        ? 'Salir de pantalla completa'
                        : 'Pantalla completa'}
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('tick');
                    setControlsOpen(false);
                    onOpenSettings();
                  }}
                  className="w-full min-h-[40px] px-3.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 text-xs font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <Settings className="w-4 h-4 text-cyan-400" />
                  <span>Todos los ajustes del programa</span>
                </button>

                {confirmExitOpen ? (
                  <div className="flex items-center gap-1.5 bg-slate-950 border border-rose-500/50 rounded-xl p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmExitOpen(false);
                        setControlsOpen(false);
                        onBackToLobby();
                      }}
                      className="flex-1 min-h-[36px] px-3 rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 font-bold text-xs whitespace-nowrap cursor-pointer"
                    >
                      Confirmar salida
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmExitOpen(false)}
                      className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs whitespace-nowrap cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (settings.confirmBeforeExitGame) {
                        setConfirmExitOpen(true);
                      } else {
                        setControlsOpen(false);
                        onBackToLobby();
                      }
                    }}
                    className="w-full min-h-[40px] px-3.5 rounded-xl bg-slate-900 hover:bg-rose-950/50 border border-slate-700/80 hover:border-rose-500/50 text-slate-200 hover:text-rose-200 text-xs font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4 text-rose-400" />
                    <span>Volver al menú principal</span>
                  </button>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Main Dedicated Fullscreen Game Stage */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col px-2.5 sm:px-5 py-2 sm:py-3 overflow-hidden">
        <GameArena
          initialMode={initialMode}
          onSwitchMode={onSwitchMode}
          settings={settings}
          dictStats={dictStats}
          stats={stats}
          pendingPuzzle={pendingPuzzle}
          onClearPendingPuzzle={onClearPendingPuzzle}
          onSavePuzzle={onSavePuzzle}
          onRecordSurvivalBest={onRecordSurvivalBest}
          onRecordBombaBest={onRecordBombaBest}
          onRecordDueloFinalWin={onRecordDueloFinalWin}
          onRecordRound={onRecordRound}
          onRecordMatchEnd={onRecordMatchEnd}
          onStageStateChange={handleStageStateChange}
        />
      </main>
    </motion.div>
  );
}

