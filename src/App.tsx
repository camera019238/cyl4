import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  ArrowUpRight,
  Award,
  BookOpen,
  Brain,
  Calendar,
  ChartColumn,
  Cloud,
  Gamepad2,
  Globe,
  LogIn,
  Settings,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import appIconImg from './assets/images/cifras_letras_icon_1796241510090.jpg';
import { AuthModal } from './components/AuthModal';
import { ChallengesHub } from './components/ChallengesHub';
import { DailyChallengeView } from './components/DailyChallengeView';
import { DevToolsOverlay } from './components/DevToolsOverlay';
import { DictionaryLab } from './components/DictionaryLab';
import { GamePage } from './components/GamePage';
import { IntroSplash } from './components/IntroSplash';
import { ModeSelectPage } from './components/ModeSelectPage';
import { MultiplayerArena } from './components/MultiplayerArena';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsModal } from './components/SettingsModal';
import { SimbolosPromoBanner } from './components/SimbolosPromoBanner';
import { StatsView } from './components/StatsView';
import { StudioLobbyPortal } from './components/StudioLobbyPortal';
import { useAuth } from './contexts/AuthContext';
import { exportCloudflarePagesZip } from './engine/cloudflareExport';
import { dictionaryEngine, type DictionaryStats } from './engine/dictionary';
import { soundEngine } from './engine/sound';
import {
  type AchievementDef,
  type AppSettings,
  type ChallengeStats,
  type DailyRecord,
  DEFAULT_SETTINGS,
  type GameMode,
  deleteSavedPuzzleInStats,
  evaluateAchievements,
  loadSettings,
  loadStats,
  normalizeImportedStats,
  type PlayerStats,
  recordRoundInStats,
  resetPlayerStats,
  type RoundHistoryEntry,
  type SavedPuzzle,
  saveDailyRecord,
  savePuzzleInStats,
  saveSettings,
  saveStats,
  updateChallengeStats,
} from './engine/storage';
import { usePWAInstall } from './hooks/usePWAInstall';

type NavTabId =
  | 'plato'
  | 'multijugador'
  | 'diario'
  | 'desafios'
  | 'diccionario'
  | 'estadisticas';

const NAV_TABS: {
  id: NavTabId;
  label: string;
  icon: typeof Gamepad2;
}[] = [
  { id: 'plato', label: 'Inicio', icon: Gamepad2 },
  { id: 'multijugador', label: 'Salas PIN', icon: Users },
  { id: 'diario', label: 'Reto Diario', icon: Calendar },
  { id: 'desafios', label: 'Desafíos', icon: Brain },
  { id: 'diccionario', label: 'Diccionario', icon: BookOpen },
  { id: 'estadisticas', label: 'Récords', icon: ChartColumn },
];

function getInitialInvitePin(): string {
  if (typeof window === 'undefined') return '';
  try {
    const pin = new URLSearchParams(window.location.search).get('sala') ?? '';
    const cleaned = pin.replace(/\D/g, '').slice(0, 6);
    return cleaned.length === 6 ? cleaned : '';
  } catch {
    return '';
  }
}

function enterBrowserFullscreen(): void {
  if (typeof document === 'undefined') return;
  try {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
    };
    if (doc.fullscreenElement || doc.webkitFullscreenElement) return;
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (typeof el.requestFullscreen === 'function') {
      const res = el.requestFullscreen();
      if (res && typeof res.catch === 'function') {
        res.catch(() => {});
      }
    } else if (typeof el.webkitRequestFullscreen === 'function') {
      el.webkitRequestFullscreen();
    }
  } catch {
    // Ignore fullscreen restrictions in embedded previews
  }
}

function exitBrowserFullscreen(): void {
  if (typeof document === 'undefined') return;
  try {
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
      webkitFullscreenElement?: Element | null;
    };
    if (doc.fullscreenElement && typeof doc.exitFullscreen === 'function') {
      doc.exitFullscreen().catch(() => {});
    } else if (
      doc.webkitFullscreenElement &&
      typeof doc.webkitExitFullscreen === 'function'
    ) {
      doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore fullscreen exit errors
  }
}

export default function App() {
  const { user, profile, isVerified, syncStatsToCloud } = useAuth();
  const [initialInvitePin] = useState<string>(() => getInitialInvitePin());
  const [activeTab, setActiveTab] = useState<NavTabId>(() =>
    getInitialInvitePin() ? 'multijugador' : 'plato',
  );
  const [activePage, setActivePage] = useState<'lobby' | 'modes' | 'game'>('lobby');
  const [stagePhase, setStagePhase] = useState<
    'idle' | 'leaving-to-game' | 'leaving-to-lobby'
  >('idle');
  const transitionTimerRef = useRef<number | null>(null);

  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [stats, setStats] = useState<PlayerStats>(() => loadStats());
  const [dictStats, setDictStats] = useState<DictionaryStats>(() =>
    dictionaryEngine.getStats(),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [devToolsOpen, setDevToolsOpen] = useState(false);
  const [fpsValue, setFpsValue] = useState(60);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [pwaBannerDismissed, setPwaBannerDismissed] = useState(false);
  const { isInstalled } = usePWAInstall();
  const [achievementToast, setAchievementToast] =
    useState<AchievementDef | null>(null);
  const [exportToastNote, setExportToastNote] = useState<string | null>(null);
  const [pendingPuzzle, setPendingPuzzle] = useState<SavedPuzzle | null>(null);
  const [selectedMode, setSelectedMode] = useState<GameMode>('partida');
  const [showIntro, setShowIntro] = useState(() =>
    getInitialInvitePin() ? false : settings.showIntroOnStart,
  );
  const [entranceCycle, setEntranceCycle] = useState(0);
  const [lockedHostedRoomPin, setLockedHostedRoomPin] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (!lockedHostedRoomPin) return;
    if (activeTab !== 'multijugador') {
      setActiveTab('multijugador');
    }
    if (activePage !== 'lobby') {
      setActivePage('lobby');
      setStagePhase('idle');
    }
  }, [lockedHostedRoomPin, activeTab, activePage]);

  useEffect(() => {
    soundEngine.setConfig(
      true,
      settings.volume,
      settings.speechRate,
      !showIntro && settings.ambientMusicEnabled,
      {
        soundLengthProfile: settings.soundLengthProfile,
        studioReverbLevel: settings.studioReverbLevel,
        applauseAndCrowdEnabled: settings.applauseAndCrowdEnabled,
        uiTransitionSoundsEnabled: settings.uiTransitionSoundsEnabled,
      },
    );
    saveSettings({ ...settings, soundEnabled: true });
  }, [settings, showIntro]);

  useEffect(() => {
    const handleDevShortcut = (e: KeyboardEvent) => {
      if (!settings.devToolsEnabled) return;
      if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        (e.code === 'KeyD' || e.key.toLowerCase() === 'd')
      ) {
        e.preventDefault();
        setDevToolsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleDevShortcut);
    return () => window.removeEventListener('keydown', handleDevShortcut);
  }, [settings.devToolsEnabled]);

  useEffect(() => {
    if (!settings.showFpsAndLatencyBadge) return;
    let frameCount = 0;
    let lastTime = performance.now();
    let rafId = 0;
    const loop = (now: number) => {
      frameCount++;
      if (now - lastTime >= 1000) {
        setFpsValue(Math.round((frameCount * 1000) / (now - lastTime)));
        frameCount = 0;
        lastTime = now;
      }
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [settings.showFpsAndLatencyBadge]);

  useEffect(() => {
    const unsub = dictionaryEngine.subscribe(setDictStats);
    void dictionaryEngine.ensureLoaded();
    return unsub;
  }, []);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  const showAchievementToast = useCallback((list: AchievementDef[]) => {
    if (list.length === 0) return;
    setAchievementToast(list[0]);
    window.setTimeout(() => {
      setAchievementToast((curr) => (curr?.id === list[0].id ? null : curr));
    }, 4200);
  }, []);

  const handleOpenModesPage = useCallback(() => {
    if (stagePhase !== 'idle' || activePage !== 'lobby') return;
    soundEngine.play('tick');
    setActivePage('modes');
    try {
      if (window.location.hash !== '#modos') {
        window.history.pushState({ page: 'modes' }, '', '#modos');
      }
    } catch {
      // Ignore history API restrictions in embedded sandboxes
    }
  }, [activePage, stagePhase]);

  const handleEnterGamePage = useCallback(
    (modeOverride?: GameMode) => {
      if (stagePhase !== 'idle' || activePage === 'game') return;
      if (modeOverride) {
        setSelectedMode(modeOverride);
      }
      enterBrowserFullscreen();
      soundEngine.play('gong');
      soundEngine.play('stageWhoosh');
      setStagePhase('leaving-to-game');
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
      transitionTimerRef.current = window.setTimeout(() => {
        setActivePage('game');
        setStagePhase('idle');
        try {
          if (window.location.hash !== '#jugar') {
            window.history.pushState({ page: 'game' }, '', '#jugar');
          }
        } catch {
          // Ignore history API restrictions in embedded sandboxes
        }
      }, 420);
    },
    [activePage, stagePhase],
  );

  const handleBackToLobby = useCallback(() => {
    if (stagePhase !== 'idle' || activePage === 'lobby') return;
    exitBrowserFullscreen();
    soundEngine.stopRoundTrack();
    soundEngine.play('stageWhoosh');
    setStagePhase('leaving-to-lobby');
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
    }
    transitionTimerRef.current = window.setTimeout(() => {
      setActivePage('lobby');
      setStagePhase('idle');
      setEntranceCycle((c) => c + 1);
      try {
        if (window.location.hash === '#jugar' || window.location.hash === '#modos') {
          window.history.replaceState(
            null,
            '',
            window.location.pathname + window.location.search,
          );
        }
      } catch {
        // Ignore history API restrictions in embedded sandboxes
      }
    }, 360);
  }, [activePage, stagePhase]);

  useEffect(() => {
    if (!lockedHostedRoomPin) return;
    try {
      window.history.pushState(
        { lockedRoom: lockedHostedRoomPin },
        '',
        window.location.pathname + window.location.search,
      );
    } catch {
      // Ignore history API restrictions in embedded sandboxes
    }
  }, [lockedHostedRoomPin]);

  useEffect(() => {
    const onPopState = () => {
      if (lockedHostedRoomPin) {
        soundEngine.play('error');
        try {
          window.history.pushState(
            { lockedRoom: lockedHostedRoomPin },
            '',
            window.location.pathname + window.location.search,
          );
        } catch {
          // Ignore history API restrictions in embedded sandboxes
        }
        return;
      }
      if (stagePhase !== 'idle') return;
      if (activePage === 'game') {
        handleBackToLobby();
      } else if (activePage === 'modes') {
        soundEngine.play('tick');
        setActivePage('lobby');
        setEntranceCycle((c) => c + 1);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activePage, stagePhase, handleBackToLobby, lockedHostedRoomPin]);

  const handleRecordRound = useCallback(
    (entry: RoundHistoryEntry) => {
      setStats((prev) => {
        const res = recordRoundInStats(prev, entry);
        showAchievementToast(res.newlyUnlocked);
        void syncStatsToCloud(res.stats);
        return res.stats;
      });
    },
    [showAchievementToast, syncStatsToCloud],
  );

  const handleRecordMatchEnd = useCallback(
    (outcome: 'win' | 'loss' | 'draw' | 'solo') => {
      setStats((prev) => {
        const { updated, newlyUnlocked } = evaluateAchievements({
          ...prev,
          gamesPlayed: prev.gamesPlayed + 1,
          cpuWins: prev.cpuWins + (outcome === 'win' ? 1 : 0),
          cpuLosses: prev.cpuLosses + (outcome === 'loss' ? 1 : 0),
          cpuDraws: prev.cpuDraws + (outcome === 'draw' ? 1 : 0),
        });
        saveStats(updated);
        showAchievementToast(newlyUnlocked);
        return updated;
      });
    },
    [showAchievementToast],
  );

  const handleSaveDaily = useCallback(
    (record: DailyRecord) => {
      setStats((prev) => {
        const res = saveDailyRecord(prev, record);
        showAchievementToast(res.newlyUnlocked);
        return res.stats;
      });
    },
    [showAchievementToast],
  );

  const handleSavePuzzle = useCallback((puzzle: SavedPuzzle) => {
    setStats((prev) => savePuzzleInStats(prev, puzzle));
  }, []);

  const handleDeleteSavedPuzzle = useCallback((puzzleId: string) => {
    setStats((prev) => deleteSavedPuzzleInStats(prev, puzzleId));
  }, []);

  const handleReplayPuzzle = useCallback(
    (puzzle: SavedPuzzle) => {
      setPendingPuzzle(puzzle);
      setActiveTab('plato');
      handleEnterGamePage();
    },
    [handleEnterGamePage],
  );

  const handleUpdateChallengeStats = useCallback(
    (
      updater: (curr: ChallengeStats) => Partial<ChallengeStats>,
      bonusPoints = 0,
    ) => {
      setStats((prev) => {
        const res = updateChallengeStats(prev, updater, bonusPoints);
        showAchievementToast(res.newlyUnlocked);
        return res.stats;
      });
    },
    [showAchievementToast],
  );

  const handleRecordSurvivalBest = useCallback(
    (roundsCleared: number) => {
      setStats((prev) => {
        const { updated, newlyUnlocked } = evaluateAchievements({
          ...prev,
          survivalBestRounds: Math.max(prev.survivalBestRounds, roundsCleared),
        });
        saveStats(updated);
        showAchievementToast(newlyUnlocked);
        return updated;
      });
    },
    [showAchievementToast],
  );

  const handleRecordDueloFinalWin = useCallback(
    (won: boolean) => {
      if (!won) return;
      setStats((prev) => {
        const { updated, newlyUnlocked } = evaluateAchievements({
          ...prev,
          dueloFinalWins: prev.dueloFinalWins + 1,
        });
        saveStats(updated);
        showAchievementToast(newlyUnlocked);
        return updated;
      });
    },
    [showAchievementToast],
  );

  const handleResetDictionary = () => {
    void dictionaryEngine.reloadDefault();
  };

  const handleHeaderCloudflareExport = async () => {
    const res = await exportCloudflarePagesZip();
    setExportToastNote(
      res.ok
        ? 'ZIP listo (cifras-y-letras-cloudflare.zip): súbelo a Cloudflare Pages (Upload assets) o usa "npm run cf:deploy" para Workers.'
        : (res.error ?? 'No se pudo generar el ZIP para Cloudflare.'),
    );
    window.setTimeout(() => setExportToastNote(null), 6500);
  };

  const handleFinishIntro = useCallback(() => {
    setShowIntro(false);
    setEntranceCycle((c) => c + 1);
  }, []);

  const handleReplayIntro = useCallback(() => {
    if (lockedHostedRoomPin) {
      soundEngine.play('error');
      return;
    }
    soundEngine.stopRoundTrack();
    setSettingsOpen(false);
    setActivePage('lobby');
    setStagePhase('idle');
    setShowIntro(true);
  }, [lockedHostedRoomPin]);

  const showLobbyShell =
    !showIntro && activePage === 'lobby' && stagePhase === 'idle';
  const showModesPage =
    !showIntro && activePage === 'modes' && stagePhase === 'idle';
  const showGamePage =
    !showIntro && activePage === 'game' && stagePhase === 'idle';

  const isEcoMode = settings.cpuEfficiencyProfile !== 'balanced';
  const effectiveJuice =
    settings.reducedMotion || isEcoMode ? 'sutil' : settings.animationJuiceLevel;

  const rootVisualClasses = [
    'min-h-screen flex flex-col bg-[#070D19] text-slate-100 studio-backdrop overflow-x-hidden',
    `studio-theme-${settings.studioTheme}`,
    `font-theme-${settings.fontTheme}`,
    `juice-level-${effectiveJuice}`,
    settings.tileBouncePhysics && !settings.reducedMotion && !isEcoMode
      ? 'juice-tile-bounce'
      : '',
    settings.highContrastTiles ? 'high-contrast-tiles' : '',
    settings.fontScale === 'large'
      ? 'font-scale-large'
      : settings.fontScale === 'xl'
        ? 'font-scale-xl'
        : '',
    settings.glassBlurIntensity === 'none'
      ? 'blur-mode-none'
      : settings.glassBlurIntensity === 'soft'
        ? 'blur-mode-soft'
        : '',
    settings.disableHeavyShadows || isEcoMode ? 'cpu-eco-shadows' : '',
    settings.reducedMotion || isEcoMode ? 'cpu-eco-animations' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const motionSpringTransition =
    effectiveJuice === 'jugoso'
      ? { type: 'spring' as const, stiffness: 360, damping: 16, mass: 0.9 }
      : effectiveJuice === 'plato'
        ? { type: 'spring' as const, stiffness: 290, damping: 22 }
        : { duration: 0.16, ease: 'easeOut' as const };

  return (
    <MotionConfig
      reducedMotion={settings.reducedMotion || isEcoMode ? 'always' : 'user'}
      transition={motionSpringTransition}
    >
      <div className={rootVisualClasses}>
      <AnimatePresence>
        {showIntro && (
          <IntroSplash
            volume={settings.volume}
            soundEnabled={settings.soundEnabled}
            disableVideo={settings.disableBackgroundVideo}
            onFinish={handleFinishIntro}
          />
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait">
        {showLobbyShell && (
          <motion.div
            key={`studio-shell-${entranceCycle}`}
            initial="hidden"
            animate="visible"
            exit="exit"
            variants={{
              hidden: {},
              visible: {},
              exit: {
                transition: { staggerChildren: 0.045, staggerDirection: -1 },
              },
            }}
            className="min-h-screen flex flex-col"
          >
            <motion.header
              initial={{ y: -76, opacity: 0 }}
              animate={{
                y: 0,
                opacity: 1,
                transition: { type: 'spring', stiffness: 280, damping: 22, mass: 0.85 },
              }}
              exit={{
                y: -86,
                opacity: 0,
                scale: 0.96,
                filter: 'blur(6px)',
                transition: { duration: 0.36, ease: [0.4, 0, 0.2, 1] },
              }}
              className="sticky top-0 z-30 h-16 bg-[#070D19]/90 backdrop-blur-md border-b border-slate-800/90 px-4"
            >
              <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-4">
                <motion.div
                  initial={{ x: -24, scale: 0.82, opacity: 0 }}
                  animate={{
                    x: 0,
                    scale: 1,
                    opacity: 1,
                    transition: { type: 'spring', stiffness: 320, damping: 18, delay: 0.08 },
                  }}
                  className="flex items-center gap-3 shrink-0"
                >
                  <motion.div
                    initial={{ rotate: -20, scale: 0.5 }}
                    animate={{
                      rotate: 0,
                      scale: 1,
                      transition: { type: 'spring', stiffness: 340, damping: 15, delay: 0.14 },
                    }}
                    className="w-10 h-10 rounded-xl overflow-hidden border border-cyan-400/60 shadow-[0_0_16px_rgba(34,211,238,0.28)] shrink-0 bg-[#070D19]"
                  >
                    <img
                      src={appIconImg}
                      alt="Cifras y Letras: Plató v4"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </motion.div>
                  <div className="flex flex-col leading-tight">
                    <span className="font-display font-extrabold text-base sm:text-lg tracking-tight text-white whitespace-nowrap">
                      Cifras y Letras
                    </span>
                    <span className="text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-amber-300 whitespace-nowrap">
                      Plató v4
                    </span>
                  </div>
                </motion.div>

                {lockedHostedRoomPin ? (
                  <div
                    role="status"
                    className="hidden md:flex items-center gap-2 px-3.5 py-2 rounded-xl bg-rose-950/60 border border-rose-500/45 text-xs font-bold text-rose-200 whitespace-nowrap"
                  >
                    <Users className="w-4 h-4 text-rose-300 shrink-0" />
                    <span>
                      Sala <strong className="font-mono text-amber-300">{lockedHostedRoomPin}</strong> activa · Cierra la sala para volver
                    </span>
                  </div>
                ) : (
                  <motion.nav
                    initial={{ y: -18, scale: 0.92, opacity: 0 }}
                    animate={{
                      y: 0,
                      scale: 1,
                      opacity: 1,
                      transition: { type: 'spring', stiffness: 280, damping: 20, delay: 0.14 },
                    }}
                    aria-label="Navegación principal"
                    className="hidden md:flex items-center gap-1 bg-slate-900/80 border border-slate-800 p-1 rounded-xl"
                  >
                    {NAV_TABS.map((tab, idx) => {
                      const Icon = tab.icon;
                      const isActive = activeTab === tab.id;
                      return (
                        <motion.button
                          key={tab.id}
                          type="button"
                          initial={{ opacity: 0, y: -10, scale: 0.9 }}
                          animate={{
                            opacity: 1,
                            y: 0,
                            scale: 1,
                            transition: {
                              type: 'spring',
                              stiffness: 320,
                              damping: 19,
                              delay: 0.16 + idx * 0.045,
                            },
                          }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => {
                            soundEngine.play('tick');
                            setActiveTab(tab.id);
                          }}
                          className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-cyan-500 text-slate-950 font-bold'
                              : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{tab.label}</span>
                        </motion.button>
                      );
                    })}
                  </motion.nav>
                )}

                <motion.div
                  initial={{ x: 24, opacity: 0 }}
                  animate={{
                    x: 0,
                    opacity: 1,
                    transition: { type: 'spring', stiffness: 290, damping: 20, delay: 0.2 },
                  }}
                  className="flex items-center gap-2 shrink-0"
                >
                  {pwaBannerDismissed && !lockedHostedRoomPin && (
                    <PWAInstallButton compact />
                  )}
                  {!lockedHostedRoomPin && (
                    <motion.a
                      href="https://test-cyl-3.pages.dev"
                      target="_top"
                      rel="noopener noreferrer"
                      onClick={() => soundEngine.play('tick')}
                      whileHover={{ scale: 1.04 }}
                      whileTap={{ scale: 0.94 }}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3 sm:px-3.5 rounded-xl bg-gradient-to-r from-cyan-500/20 to-sky-500/20 hover:from-cyan-500/30 hover:to-sky-500/30 border border-cyan-400/65 text-cyan-200 text-xs font-extrabold whitespace-nowrap shadow-[0_0_18px_rgba(34,211,238,0.2)] transition-colors cursor-pointer"
                      title="Abrir edición en solitario (test-cyl-3.pages.dev)"
                    >
                      <Globe className="w-4 h-4 text-cyan-300 shrink-0" />
                      <span>Solitario</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                    </motion.a>
                  )}
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.94 }}
                    onClick={() => {
                      soundEngine.play('tick');
                      setAuthModalOpen(true);
                    }}
                    className={`inline-flex items-center gap-2 min-h-[44px] px-3 sm:px-3.5 rounded-xl border text-xs font-extrabold whitespace-nowrap transition-colors cursor-pointer ${
                      user && isVerified
                        ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/55 text-emerald-200'
                        : 'bg-amber-400 hover:bg-amber-300 border-amber-300 text-slate-950'
                    }`}
                    title={
                      user && isVerified
                        ? 'Tu cuenta del plató'
                        : 'Iniciar sesión con Google o correo electrónico'
                    }
                  >
                    {user && isVerified ? (
                      <>
                        {user.photoURL ? (
                          <img
                            src={user.photoURL}
                            alt={profile?.displayName ?? user.displayName ?? 'Usuario'}
                            referrerPolicy="no-referrer"
                            className="w-5 h-5 rounded-full object-cover shrink-0"
                          />
                        ) : (
                          <span className="w-5 h-5 rounded-full bg-emerald-400 text-slate-950 font-black text-[11px] flex items-center justify-center shrink-0">
                            {(profile?.displayName || user.displayName || user.email || 'C')
                              .charAt(0)
                              .toUpperCase()}
                          </span>
                        )}
                        <span className="hidden sm:inline max-w-[110px] truncate">
                          {profile?.displayName || user.displayName || 'Mi cuenta'}
                        </span>
                      </>
                    ) : (
                      <>
                        <LogIn className="w-4 h-4 shrink-0" />
                        <span className="hidden sm:inline">Iniciar sesión</span>
                        <span className="sm:hidden">Entrar</span>
                      </>
                    )}
                  </motion.button>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.94 }}
                    onClick={() => void handleHeaderCloudflareExport()}
                    className="hidden lg:inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer"
                    title="Descargar paquete listo para Cloudflare Pages / Workers"
                  >
                    <Cloud className="w-4 h-4 shrink-0" />
                    <span>Cloudflare</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.06 }}
                    whileTap={{ scale: 0.92 }}
                    onClick={() => {
                      soundEngine.play('hint');
                      setSettingsOpen(true);
                    }}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-400 transition-colors cursor-pointer"
                    aria-label="Sonido siempre activado (ajustar volumen)"
                    title="Sonido siempre activado · Ajustar volumen"
                  >
                    <Volume2 className="w-5 h-5" />
                  </motion.button>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.06, rotate: 20 }}
                    whileTap={{ scale: 0.92 }}
                    onClick={() => setSettingsOpen(true)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 transition-colors cursor-pointer"
                    aria-label="Abrir ajustes"
                    title="Ajustes del Plató y PWA"
                  >
                    <Settings className="w-5 h-5" />
                  </motion.button>
                </motion.div>
              </div>
            </motion.header>

            {!isInstalled && !pwaBannerDismissed && !settings.compactHeader && (
              <motion.div
                initial={{ opacity: 0, y: -16 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: { type: 'spring', stiffness: 260, damping: 22, delay: 0.22 },
                }}
                exit={{
                  opacity: 0,
                  y: -24,
                  scale: 0.95,
                  transition: { duration: 0.26 },
                }}
                className="bg-[#0F1B33] border-b border-cyan-500/30 px-4 py-2.5"
              >
                <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-medium text-slate-200">
                    Instálalo, fíjalo y recárgalo.
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <PWAInstallButton alwaysShow label="Instalar como PWA" />
                    <button
                      type="button"
                      onClick={() => setPwaBannerDismissed(true)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                      aria-label="Ocultar aviso"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            <main className="flex-1 px-3 sm:px-6 py-5 pb-24 md:pb-8">
              <AnimatePresence mode="wait">
                {activeTab === 'plato' && (
                  <motion.div
                    key="tab-plato-portal"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{
                      opacity: 0,
                      y: -30,
                      scale: 0.92,
                      filter: 'blur(6px)',
                      transition: { duration: 0.34 },
                    }}
                    transition={{ type: 'spring', stiffness: 280, damping: 24 }}
                  >
                    <StudioLobbyPortal
                      stats={stats}
                      dictStats={dictStats}
                      juiceLevel={effectiveJuice}
                      floatingSpotlights={
                        settings.floatingSpotlightEffects &&
                        !settings.reducedMotion &&
                        !isEcoMode
                      }
                      onOpenModesPage={handleOpenModesPage}
                      onOpenMultiplayer={() => {
                        soundEngine.play('stageWhoosh');
                        setActiveTab('multijugador');
                      }}
                    />
                  </motion.div>
                )}
                {activeTab === 'multijugador' && (
                  <motion.div
                    key="tab-multijugador"
                    initial={{ opacity: 0, y: 26, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{
                      opacity: 0,
                      y: -24,
                      scale: 0.92,
                      transition: { duration: 0.28 },
                    }}
                    transition={{ type: 'spring', stiffness: 280, damping: 22 }}
                  >
                    <MultiplayerArena
                      stats={stats}
                      settings={settings}
                      initialPin={initialInvitePin}
                      onHostedRoomLockChange={setLockedHostedRoomPin}
                      onSyncMatchWin={(won) => {
                        void syncStatsToCloud(stats, won);
                      }}
                    />
                  </motion.div>
                )}
                {activeTab === 'diario' && (
                  <motion.div
                    key="tab-diario"
                    initial={{ opacity: 0, y: 26, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{
                      opacity: 0,
                      y: -24,
                      scale: 0.92,
                      transition: { duration: 0.28 },
                    }}
                    transition={{ type: 'spring', stiffness: 280, damping: 22 }}
                  >
                    <DailyChallengeView
                      dictStats={dictStats}
                      stats={stats}
                      onSaveDaily={handleSaveDaily}
                    />
                  </motion.div>
                )}
                {activeTab === 'desafios' && (
                  <motion.div
                    key="tab-desafios"
                    initial={{ opacity: 0, y: 26, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{
                      opacity: 0,
                      y: -24,
                      scale: 0.92,
                      transition: { duration: 0.28 },
                    }}
                    transition={{ type: 'spring', stiffness: 280, damping: 22 }}
                  >
                    <ChallengesHub
                      dictStats={dictStats}
                      stats={stats}
                      onUpdateChallengeStats={handleUpdateChallengeStats}
                    />
                  </motion.div>
                )}
                {activeTab === 'diccionario' && (
                  <motion.div
                    key="tab-diccionario"
                    initial={{ opacity: 0, y: 26, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{
                      opacity: 0,
                      y: -24,
                      scale: 0.92,
                      transition: { duration: 0.28 },
                    }}
                    transition={{ type: 'spring', stiffness: 280, damping: 22 }}
                  >
                    <DictionaryLab dictStats={dictStats} />
                  </motion.div>
                )}
                {activeTab === 'estadisticas' && (
                  <motion.div
                    key="tab-estadisticas"
                    initial={{ opacity: 0, y: 26, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{
                      opacity: 0,
                      y: -24,
                      scale: 0.92,
                      transition: { duration: 0.28 },
                    }}
                    transition={{ type: 'spring', stiffness: 280, damping: 22 }}
                  >
                    <StatsView
                      stats={stats}
                      onUpdateStats={setStats}
                      onReplayPuzzle={handleReplayPuzzle}
                      onDeleteSavedPuzzle={handleDeleteSavedPuzzle}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
              {settings.showSimbolosAds && !lockedHostedRoomPin && (
                <div className="max-w-5xl mx-auto mt-6">
                  <SimbolosPromoBanner
                    compact
                    variant={
                      activeTab === 'multijugador'
                        ? 1
                        : activeTab === 'desafios'
                          ? 2
                          : activeTab === 'diario'
                            ? 3
                            : activeTab === 'diccionario'
                              ? 4
                              : activeTab === 'estadisticas'
                                ? 5
                                : 0
                    }
                  />
                </div>
              )}
            </main>

            {!lockedHostedRoomPin && (
              <motion.nav
                initial={{ y: 80, opacity: 0 }}
                animate={{
                  y: 0,
                  opacity: 1,
                  transition: { type: 'spring', stiffness: 270, damping: 22, delay: 0.3 },
                }}
                exit={{
                  y: 92,
                  opacity: 0,
                  transition: { duration: 0.32, ease: [0.4, 0, 0.2, 1] },
                }}
                aria-label="Navegación móvil"
                className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#070D19]/95 backdrop-blur-md border-t border-slate-800 pb-safe"
              >
                <div className="grid grid-cols-6 h-16">
                  {NAV_TABS.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          soundEngine.play('tick');
                          setActiveTab(tab.id);
                        }}
                        className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-semibold transition-colors cursor-pointer ${
                          isActive ? 'text-cyan-400' : 'text-slate-400'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </motion.nav>
            )}
          </motion.div>
        )}

        {showModesPage && (
          <ModeSelectPage
            key="dedicated-modes-page-shell"
            selectedMode={selectedMode}
            studioTheme={settings.studioTheme}
            onSelectAndPlay={(mode) => handleEnterGamePage(mode)}
            onBackToLobby={handleBackToLobby}
          />
        )}

        {showGamePage && (
          <GamePage
            key="dedicated-game-page-shell"
            initialMode={selectedMode}
            onSwitchMode={setSelectedMode}
            settings={settings}
            onOpenSettings={() => setSettingsOpen(true)}
            onChangeVolume={(volume) =>
              setSettings((s) => ({ ...s, volume }))
            }
            onChangeTimeLimit={(seconds, targetPhase) =>
              setSettings((s) => {
                if (targetPhase === 'cifras') {
                  return { ...s, cifrasTimeLimit: seconds, timeLimit: seconds };
                }
                if (targetPhase === 'letras') {
                  return { ...s, letrasTimeLimit: seconds, timeLimit: seconds };
                }
                return {
                  ...s,
                  timeLimit: seconds,
                  cifrasTimeLimit: seconds,
                  letrasTimeLimit: seconds,
                };
              })
            }
            dictStats={dictStats}
            stats={stats}
            pendingPuzzle={pendingPuzzle}
            onLoadPuzzle={(puzzle) => setPendingPuzzle(puzzle)}
            onClearPendingPuzzle={() => setPendingPuzzle(null)}
            onSavePuzzle={handleSavePuzzle}
            onRecordSurvivalBest={handleRecordSurvivalBest}
            onRecordDueloFinalWin={handleRecordDueloFinalWin}
            onRecordRound={handleRecordRound}
            onRecordMatchEnd={handleRecordMatchEnd}
            onBackToLobby={handleBackToLobby}
          />
        )}
      </AnimatePresence>

      {!showIntro && (
        <>
          <AnimatePresence>
            {achievementToast && (
              <motion.div
                initial={{ opacity: 0, x: 40, scale: 0.9 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 40, scale: 0.9 }}
                transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                role="status"
                className="fixed bottom-20 md:bottom-6 right-4 z-50 max-w-xs bg-[#0F1B33] border border-amber-400/60 rounded-xl px-4 py-3 shadow-2xl flex items-start gap-3"
              >
                <Award className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Logro desbloqueado
                  </div>
                  <div className="text-sm font-bold text-white mt-0.5">
                    {achievementToast.title}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {exportToastNote && (
              <motion.div
                initial={{ opacity: 0, x: -40, scale: 0.9 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -40, scale: 0.9 }}
                transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                role="status"
                className="fixed bottom-20 md:bottom-6 left-4 z-50 max-w-sm bg-[#0F1B33] border border-amber-400/60 rounded-xl px-4 py-3 shadow-2xl flex items-start gap-3"
              >
                <Cloud className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-200 leading-relaxed">
                  {exportToastNote}
                </div>
                <button
                  type="button"
                  onClick={() => setExportToastNote(null)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Cerrar aviso"
                >
                  <X className="w-4 h-4" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <OfflineIndicator />

          <SettingsModal
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            settings={settings}
            onChangeSettings={setSettings}
            dictStats={dictStats}
            stats={stats}
            onResetDictionary={handleResetDictionary}
            onResetSettings={() => {
              soundEngine.play('undo');
              setSettings({ ...DEFAULT_SETTINGS });
            }}
            onResetStats={() => {
              soundEngine.play('undo');
              setStats(resetPlayerStats());
            }}
            onImportBackup={(raw) => {
              if (raw.settings && typeof raw.settings === 'object') {
                const imported = raw.settings;
                setSettings((prev) => ({
                  ...prev,
                  ...imported,
                  cifrasTimeLimit:
                    typeof imported.cifrasTimeLimit === 'number'
                      ? imported.cifrasTimeLimit
                      : typeof imported.timeLimit === 'number' &&
                          imported.timeLimit !== 30 &&
                          imported.timeLimit !== 45
                        ? imported.timeLimit
                        : prev.cifrasTimeLimit,
                  letrasTimeLimit:
                    typeof imported.letrasTimeLimit === 'number'
                      ? imported.letrasTimeLimit
                      : typeof imported.timeLimit === 'number' &&
                          imported.timeLimit !== 30 &&
                          imported.timeLimit !== 45
                        ? imported.timeLimit
                        : prev.letrasTimeLimit,
                }));
              }
              const restored = normalizeImportedStats(raw.stats);
              if (restored) {
                setStats(restored);
                return true;
              }
              return false;
            }}
            onReplayIntro={handleReplayIntro}
            disableReplayIntro={Boolean(lockedHostedRoomPin)}
            onOpenDevTools={() => {
              setSettingsOpen(false);
              setDevToolsOpen(true);
            }}
          />

          <AuthModal
            open={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
          />
        </>
      )}

      {settings.showFpsAndLatencyBadge && (
        <div
          className="fixed bottom-20 md:bottom-4 left-4 z-40 px-2.5 py-1 rounded-lg bg-slate-950/90 border border-cyan-500/40 text-[11px] font-mono text-cyan-300 shadow-lg pointer-events-none"
          aria-hidden="true"
        >
          {fpsValue} FPS · {navigator.onLine ? 'ONLINE' : 'OFFLINE'}
        </div>
      )}

      <DevToolsOverlay
        open={devToolsOpen}
        onClose={() => setDevToolsOpen(false)}
        settings={settings}
        onChangeSettings={setSettings}
        stats={stats}
        onChangeStats={setStats}
        dictStats={dictStats}
        onJumpTab={(tab) => {
          if (lockedHostedRoomPin && tab !== 'multijugador') {
            soundEngine.play('error');
            return;
          }
          setActiveTab(tab);
        }}
        onJumpPage={(page) => {
          if (lockedHostedRoomPin && page !== 'lobby') {
            soundEngine.play('error');
            return;
          }
          if (page === 'game') {
            handleEnterGamePage();
          } else {
            setActivePage(page);
          }
        }}
        onReplayIntro={handleReplayIntro}
        onTestAchievementToast={() =>
          showAchievementToast([
            {
              id: 'dev_test',
              title: 'Prueba DevTools · Maestro del Plató',
              description: 'Notificación de prueba disparada desde la consola.',
              check: () => true,
            },
          ])
        }
      />
      </div>
    </MotionConfig>
  );
}
