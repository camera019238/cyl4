import { motion, useReducedMotion } from 'motion/react';
import { Play, Users } from 'lucide-react';
import type { DictionaryStats } from '../engine/dictionary';
import { GAME_MODES_CATALOG } from '../engine/modes';
import type { AnimationJuiceLevel, PlayerStats } from '../engine/storage';

interface StudioLobbyPortalProps {
  stats: PlayerStats;
  dictStats: DictionaryStats;
  juiceLevel?: AnimationJuiceLevel;
  floatingSpotlights?: boolean;
  onOpenModesPage: () => void;
  onOpenMultiplayer: () => void;
}

const DECORATIVE_TILES: {
  label: string;
  kind: 'cifra' | 'letra';
  pos: string;
  rot: number;
  delay: number;
}[] = [
  { label: '100', kind: 'cifra', pos: 'top-6 left-6 sm:left-12', rot: -10, delay: 0.05 },
  { label: 'C', kind: 'letra', pos: 'top-8 right-6 sm:right-14', rot: 9, delay: 0.12 },
  { label: '75', kind: 'cifra', pos: 'bottom-7 left-8 sm:left-16', rot: 7, delay: 0.18 },
  { label: 'L', kind: 'letra', pos: 'bottom-6 right-8 sm:right-16', rot: -8, delay: 0.24 },
];

export function StudioLobbyPortal({
  stats,
  dictStats: _dictStats,
  juiceLevel = 'jugoso',
  floatingSpotlights = true,
  onOpenModesPage,
  onOpenMultiplayer,
}: StudioLobbyPortalProps) {
  const prefersReducedMotion = useReducedMotion();
  const isJuicy = !prefersReducedMotion && juiceLevel === 'jugoso';
  const showSpots = !prefersReducedMotion && floatingSpotlights && juiceLevel !== 'sutil';

  return (
    <motion.section
      initial="hidden"
      animate="visible"
      exit="exit"
      variants={{
        hidden: {},
        visible: {
          transition: { staggerChildren: 0.075, delayChildren: 0.04 },
        },
        exit: {
          transition: { staggerChildren: 0.05, staggerDirection: -1 },
        },
      }}
      className="w-full max-w-5xl mx-auto flex-1 h-full min-h-0 flex items-center justify-center py-1 sm:py-2"
    >
      <motion.div
        variants={{
          hidden: { opacity: 0, y: 28, scale: isJuicy ? 0.9 : 0.95 },
          visible: {
            opacity: 1,
            y: 0,
            scale: 1,
            transition: isJuicy
              ? { type: 'spring', stiffness: 280, damping: 16 }
              : { type: 'spring', stiffness: 250, damping: 21 },
          },
          exit: {
            opacity: 0,
            y: -48,
            scale: 0.84,
            filter: 'blur(8px)',
            transition: { duration: 0.42, ease: [0.4, 0, 0.2, 1] },
          },
        }}
        className="relative w-full h-full max-h-full overflow-hidden rounded-3xl broadcast-card bg-gradient-to-b from-[#101F3D] via-[#0B162C] to-[#081020] border border-cyan-500/35 px-4 py-5 sm:px-10 sm:py-8 text-center flex flex-col items-center justify-center gap-4 sm:gap-6"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 studio-floor-grid opacity-55"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[560px] h-[340px] rounded-full bg-[radial-gradient(circle,rgba(34,211,238,0.16)_0%,rgba(251,191,36,0.08)_42%,transparent_72%)] blur-2xl"
        />
        {showSpots && (
          <>
            <motion.div
              aria-hidden="true"
              animate={{ rotate: [-12, 10, -12], opacity: [0.16, 0.34, 0.16] }}
              transition={{ duration: 6.2, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute -top-24 -left-16 w-64 h-[145%] bg-gradient-to-r from-transparent via-cyan-300/14 to-transparent blur-xl"
            />
            <motion.div
              aria-hidden="true"
              animate={{ rotate: [12, -10, 12], opacity: [0.14, 0.32, 0.14] }}
              transition={{ duration: 7.4, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute -top-24 -right-16 w-64 h-[145%] bg-gradient-to-r from-transparent via-amber-300/14 to-transparent blur-xl"
            />
          </>
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/75 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-400/60 to-transparent"
        />

        {DECORATIVE_TILES.map((tile) => (
          <motion.div
            key={tile.label}
            aria-hidden="true"
            animate={
              prefersReducedMotion
                ? undefined
                : isJuicy
                  ? {
                      y: [0, -11, 0],
                      rotate: [tile.rot - 3, tile.rot + 4, tile.rot - 3],
                      scale: [1, 1.07, 1],
                      transition: {
                        duration: 2.9 + tile.delay * 3,
                        repeat: Infinity,
                        ease: 'easeInOut',
                      },
                    }
                  : {
                      y: [0, -6, 0],
                      transition: {
                        duration: 3.6 + tile.delay * 3,
                        repeat: Infinity,
                        ease: 'easeInOut',
                      },
                    }
            }
            style={{ rotate: tile.rot }}
            className={`hidden sm:flex absolute ${tile.pos} w-11 h-11 rounded-xl font-mono font-black text-sm items-center justify-center border ${
              tile.kind === 'cifra'
                ? 'bg-cyan-950/75 border-cyan-400/45 text-cyan-200 shadow-[0_0_24px_rgba(34,211,238,0.18)]'
                : 'bg-amber-950/75 border-amber-400/45 text-amber-200 shadow-[0_0_24px_rgba(251,191,36,0.18)]'
            }`}
          >
            {tile.label}
          </motion.div>
        ))}

        <div className="relative z-10 flex items-center justify-center gap-3 sm:gap-4 shrink-0">
          <motion.div
            whileHover={isJuicy ? { rotate: -14, scale: 1.12 } : undefined}
            transition={{ type: 'spring', stiffness: 420, damping: 14 }}
            className="w-11 h-11 sm:w-14 sm:h-14 rounded-2xl game-tile flex items-center justify-center font-mono font-black text-xl sm:text-2xl text-cyan-200 -rotate-6"
          >
            9
          </motion.div>
          <motion.div
            animate={
              isJuicy
                ? {
                    boxShadow: [
                      '0 0 28px rgba(34,211,238,0.2)',
                      '0 0 42px rgba(251,191,36,0.34)',
                      '0 0 28px rgba(34,211,238,0.2)',
                    ],
                  }
                : undefined
            }
            transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
            className="px-4 sm:px-5 py-2 rounded-2xl bg-slate-950/90 border border-white/15 shadow-[0_0_32px_rgba(34,211,238,0.2)]"
          >
            <span className="font-display font-black text-lg sm:text-3xl tracking-tight whitespace-nowrap bg-gradient-to-r from-cyan-300 via-white to-amber-300 bg-clip-text text-transparent">
              Cifras y Letras
            </span>
          </motion.div>
          <motion.div
            whileHover={isJuicy ? { rotate: 14, scale: 1.12 } : undefined}
            transition={{ type: 'spring', stiffness: 420, damping: 14 }}
            className="w-11 h-11 sm:w-14 sm:h-14 rounded-2xl game-tile-selected flex items-center justify-center font-display font-black text-xl sm:text-2xl text-white rotate-6"
          >
            A
          </motion.div>
        </div>

        <div className="relative z-10 space-y-2 max-w-2xl">
          <h1 className="font-display font-black text-2xl sm:text-4xl lg:text-5xl tracking-tight text-white">
            El Plató Multijugador de{' '}
            <span className="text-amber-400">Cifras y Letras</span>
          </h1>
          <p className="text-xs sm:text-base text-slate-300 leading-snug sm:leading-relaxed max-w-xl mx-auto">
            Crea salas en directo con PIN estilo Kahoot para competir con tus amigos en tiempo real, o accede a las modalidades del plató.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] sm:text-xs font-mono text-slate-400 tabular-nums pt-0.5">
            <span>{stats.totalPoints} puntos acumulados</span>
            <span aria-hidden="true">·</span>
            <span>{stats.roundsPlayed} rondas</span>
            <span aria-hidden="true">·</span>
            <span className="text-cyan-300">
              {GAME_MODES_CATALOG.length} modos disponibles
            </span>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-center gap-3 shrink-0">
          <motion.button
            type="button"
            onClick={onOpenMultiplayer}
            whileHover={isJuicy ? { scale: 1.07, y: -3 } : { scale: 1.04, y: -1 }}
            whileTap={{ scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 440, damping: 14 }}
            className="relative group overflow-hidden inline-flex items-center justify-center gap-2.5 min-h-[48px] sm:min-h-[56px] px-6 sm:px-8 py-3 rounded-2xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-amber-400 text-slate-950 font-display font-black text-base sm:text-lg tracking-wide whitespace-nowrap shrink-0 shadow-[0_12px_40px_rgba(16,185,129,0.35)] cursor-pointer"
          >
            {!prefersReducedMotion && (
              <motion.span
                aria-hidden="true"
                animate={{ x: ['-160%', '240%'] }}
                transition={{
                  duration: 2.3,
                  repeat: Infinity,
                  repeatDelay: 1.4,
                  ease: 'easeInOut',
                }}
                className="pointer-events-none absolute inset-y-0 w-16 -skew-x-20 bg-gradient-to-r from-transparent via-white/45 to-transparent"
              />
            )}
            <Users className="w-5 h-5 relative z-10" />
            <span className="relative z-10">Salas Multijugador (PIN)</span>
          </motion.button>

          <motion.button
            type="button"
            onClick={onOpenModesPage}
            whileHover={isJuicy ? { scale: 1.06, y: -3 } : { scale: 1.03, y: -1 }}
            whileTap={{ scale: 0.93 }}
            transition={{ type: 'spring', stiffness: 440, damping: 14 }}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] sm:min-h-[56px] px-6 sm:px-7 py-3 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/50 text-cyan-200 font-display font-bold text-sm sm:text-base whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Modos de Juego</span>
          </motion.button>
        </div>
      </motion.div>
    </motion.section>
  );
}
