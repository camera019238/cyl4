import { motion, useReducedMotion } from 'motion/react';
import { Pause, Play, Plus } from 'lucide-react';

interface StudioTimerProps {
  configuredTime: number;
  maxTime: number;
  timeLeft: number;
  isRoundActive: boolean;
  isPaused: boolean;
  extraUsed: boolean;
  allowExtraTime?: boolean;
  extraSeconds?: number;
  urgencyThreshold?: number;
  climaxEnabled?: boolean;
  onTogglePause: () => void;
  onAddExtraTime: (seconds: number) => void;
}

export function StudioTimer({
  configuredTime,
  maxTime,
  timeLeft,
  isRoundActive,
  isPaused,
  extraUsed,
  allowExtraTime = true,
  extraSeconds = 15,
  urgencyThreshold = 10,
  climaxEnabled = true,
  onTogglePause,
  onAddExtraTime,
}: StudioTimerProps) {
  const prefersReducedMotion = useReducedMotion();
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const progress =
    configuredTime === 0 || maxTime <= 0
      ? 1
      : Math.max(0, Math.min(1, timeLeft / maxTime));
  const strokeDashoffset = circumference * (1 - progress);
  const isUrgent =
    configuredTime > 0 && isRoundActive && timeLeft <= urgencyThreshold;
  const isFinal5 =
    climaxEnabled &&
    configuredTime > 0 &&
    isRoundActive &&
    !isPaused &&
    timeLeft > 0 &&
    timeLeft <= 5;
  const isClimaxBuildup =
    climaxEnabled &&
    configuredTime > 0 &&
    isRoundActive &&
    !isPaused &&
    timeLeft > 5 &&
    timeLeft <= 8;
  const isWarning =
    configuredTime > 0 &&
    isRoundActive &&
    timeLeft <= Math.max(15, urgencyThreshold + 5) &&
    timeLeft > urgencyThreshold;

  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, x: 78, scale: 0.86, rotate: 4 },
        visible: {
          opacity: 1,
          x: 0,
          scale: 1,
          rotate: 0,
          transition: { type: 'spring', stiffness: 250, damping: 19, delay: 0.14 },
        },
        exit: {
          opacity: 0,
          x: 90,
          scale: 0.84,
          transition: { duration: 0.34, ease: [0.4, 0, 0.2, 1] },
        },
      }}
      className={`relative overflow-hidden broadcast-card bg-gradient-to-br from-[#101F3E] via-[#0B162C] to-[#081021] border rounded-2xl p-4 flex flex-col items-center justify-center gap-3 ${
        isFinal5
          ? 'border-amber-300 shadow-[0_0_42px_rgba(244,63,94,0.65)]'
          : isClimaxBuildup
            ? 'border-orange-400/90 shadow-[0_0_32px_rgba(251,146,60,0.45)]'
            : isUrgent
              ? 'border-rose-500/75 shadow-[0_0_28px_rgba(244,63,94,0.24)]'
              : isRoundActive
                ? 'border-amber-400/50 shadow-[0_0_24px_rgba(251,191,36,0.12)]'
                : 'border-cyan-500/35'
      }`}
    >
      {/* Top metallic gleam */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-300/70 to-transparent"
      />

      {/* Corner studio brackets */}
      <span aria-hidden="true" className="pointer-events-none absolute top-2 left-2 w-2.5 h-2.5 border-t border-l border-cyan-400/50 rounded-tl-xs" />
      <span aria-hidden="true" className="pointer-events-none absolute top-2 right-2 w-2.5 h-2.5 border-t border-r border-amber-400/50 rounded-tr-xs" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 w-2.5 h-2.5 border-b border-l border-amber-400/50 rounded-bl-xs" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 w-2.5 h-2.5 border-b border-r border-cyan-400/50 rounded-br-xs" />

      <div className="text-[10px] font-mono font-bold uppercase tracking-[0.22em] text-slate-400">
        {isFinal5 ? '¡Clímax Final!' : 'Reloj del Plató'}
      </div>

      <motion.div
        animate={
          isFinal5 && !prefersReducedMotion
            ? { scale: [1, 1.15, 0.97, 1.12, 1], rotate: [0, -3, 3, -2, 0] }
            : isClimaxBuildup && !prefersReducedMotion
              ? { scale: [1, 1.07, 1] }
              : isUrgent && !prefersReducedMotion
                ? { scale: [1, 1.06, 1] }
                : { scale: 1 }
        }
        transition={{
          duration: isFinal5 ? 0.44 : isClimaxBuildup ? 0.52 : 0.65,
          repeat: isFinal5 || isClimaxBuildup || isUrgent ? Infinity : 0,
          ease: 'easeInOut',
        }}
        className="relative w-28 h-28 flex items-center justify-center"
      >
        {/* Rotating outer decorative chronometer tick ring */}
        {!prefersReducedMotion && (
          <motion.svg
            aria-hidden="true"
            animate={
              isRoundActive && !isPaused
                ? { rotate: 360 }
                : { rotate: 0 }
            }
            transition={{
              duration: isFinal5 ? 5 : isClimaxBuildup ? 11 : 24,
              repeat: Infinity,
              ease: 'linear',
            }}
            className="absolute inset-0 w-full h-full"
            viewBox="0 0 112 112"
          >
            <circle
              cx="56"
              cy="56"
              r="52"
              stroke="currentColor"
              strokeWidth={isFinal5 ? '2.5' : '1.5'}
              strokeDasharray={isFinal5 ? '4 5' : '2 7'}
              className={
                isFinal5
                  ? 'text-amber-300/90'
                  : isUrgent
                    ? 'text-rose-400/60'
                    : 'text-cyan-400/35'
              }
              fill="transparent"
            />
          </motion.svg>
        )}

        <svg className="w-24 h-24 -rotate-90" viewBox="0 0 104 104">
          <circle
            cx="52"
            cy="52"
            r={radius}
            stroke="currentColor"
            strokeWidth="7"
            className="text-slate-800/90"
            fill="transparent"
          />
          <circle
            cx="52"
            cy="52"
            r={radius}
            stroke="currentColor"
            strokeWidth="7"
            strokeLinecap="round"
            className={`${
              configuredTime === 0
                ? 'text-cyan-400'
                : isFinal5
                  ? 'text-rose-400'
                  : isUrgent
                    ? 'text-rose-500'
                    : isWarning
                      ? 'text-orange-400'
                      : 'text-amber-400'
            } transition-all duration-500 ease-linear`}
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            fill="transparent"
          />
        </svg>
        <motion.span
          key={isUrgent || isClimaxBuildup ? timeLeft : 'steady'}
          initial={
            isFinal5
              ? { scale: 1.75, rotate: -6 }
              : isUrgent || isClimaxBuildup
                ? { scale: 1.3 }
                : false
          }
          animate={{ scale: 1, rotate: 0 }}
          transition={{
            type: 'spring',
            stiffness: isFinal5 ? 520 : 400,
            damping: isFinal5 ? 12 : 18,
          }}
          className={`absolute font-mono font-extrabold text-3xl tabular-nums ${
            isFinal5
              ? 'text-amber-200 drop-shadow-[0_0_18px_rgba(244,63,94,0.95)]'
              : isUrgent
                ? 'text-rose-400 drop-shadow-[0_0_12px_rgba(244,63,94,0.65)]'
                : 'text-white'
          }`}
        >
          {configuredTime === 0 ? '∞' : timeLeft}
        </motion.span>
      </motion.div>

      <div className="flex items-center gap-2 relative z-10">
        <button
          type="button"
          onClick={onTogglePause}
          disabled={!isRoundActive}
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none text-xs font-semibold text-cyan-200 border border-cyan-500/30 whitespace-nowrap transition-colors cursor-pointer"
        >
          {isPaused ? (
            <>
              <Play className="w-3.5 h-3.5" />
              <span>Reanudar</span>
            </>
          ) : (
            <>
              <Pause className="w-3.5 h-3.5" />
              <span>Pausar</span>
            </>
          )}
        </button>

        {allowExtraTime && (
          <button
            type="button"
            onClick={() => onAddExtraTime(extraSeconds)}
            disabled={!isRoundActive || configuredTime === 0 || extraUsed}
            title={`Comodín: añadir ${extraSeconds} segundos a esta ronda`}
            className="inline-flex items-center justify-center gap-1 min-h-[44px] px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none text-xs font-semibold text-amber-300 border border-amber-500/35 whitespace-nowrap tabular-nums transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{extraSeconds}s</span>
          </button>
        )}
      </div>
    </motion.div>
  );
}
