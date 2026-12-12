import { motion, useReducedMotion } from 'motion/react';
import { Pause, Play, Plus, Snowflake } from 'lucide-react';

interface StudioTimerProps {
  configuredTime: number;
  maxTime: number;
  timeLeft: number;
  phase?: 'cifras' | 'letras';
  isRoundActive: boolean;
  isPaused: boolean;
  freezeSecondsLeft?: number;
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
  phase,
  isRoundActive,
  isPaused,
  freezeSecondsLeft = 0,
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
  const isFrozen = isRoundActive && !isPaused && freezeSecondsLeft > 0;
  const climaxThreshold = phase === 'letras' ? 5 : 4;
  const isUrgent =
    !isFrozen && configuredTime > 0 && isRoundActive && timeLeft <= urgencyThreshold;
  const isFinal5 =
    !isFrozen &&
    climaxEnabled &&
    configuredTime > 0 &&
    isRoundActive &&
    !isPaused &&
    timeLeft > 0 &&
    timeLeft <= climaxThreshold;
  const isClimaxBuildup =
    !isFrozen &&
    climaxEnabled &&
    configuredTime > 0 &&
    isRoundActive &&
    !isPaused &&
    timeLeft > climaxThreshold &&
    timeLeft <= climaxThreshold + 3;
  const isWarning =
    !isFrozen &&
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
      className={`relative overflow-hidden broadcast-card border rounded-2xl p-2.5 sm:p-3.5 flex flex-col items-center justify-center gap-1.5 sm:gap-2.5 transition-colors duration-300 ${
        isFrozen
          ? 'bg-gradient-to-br from-[#0D2C4D] via-[#0A1E38] to-[#07152B] border-cyan-200/85 shadow-[0_0_38px_rgba(103,232,249,0.52),inset_0_0_26px_rgba(186,230,253,0.22)]'
          : isFinal5
            ? 'bg-gradient-to-br from-[#101F3E] via-[#0B162C] to-[#081021] border-amber-300 shadow-[0_0_42px_rgba(244,63,94,0.65)]'
            : isClimaxBuildup
              ? 'bg-gradient-to-br from-[#101F3E] via-[#0B162C] to-[#081021] border-orange-400/90 shadow-[0_0_32px_rgba(251,146,60,0.45)]'
              : isUrgent
                ? 'bg-gradient-to-br from-[#101F3E] via-[#0B162C] to-[#081021] border-rose-500/75 shadow-[0_0_28px_rgba(244,63,94,0.24)]'
                : isRoundActive
                  ? 'bg-gradient-to-br from-[#101F3E] via-[#0B162C] to-[#081021] border-amber-400/50 shadow-[0_0_24px_rgba(251,191,36,0.12)]'
                  : 'bg-gradient-to-br from-[#101F3E] via-[#0B162C] to-[#081021] border-cyan-500/35'
      }`}
    >
      {/* Frosted Ice Overlay when Congelar is active */}
      {isFrozen && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(165,243,252,0.16),rgba(34,211,238,0.14)_52%,rgba(224,242,254,0.22)_100%)] backdrop-blur-[2px]"
          />
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={
              prefersReducedMotion
                ? { opacity: 0.7 }
                : { opacity: [0.45, 0.8, 0.5] }
            }
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(125deg,rgba(255,255,255,0.22)_0%,transparent_28%,rgba(165,243,252,0.14)_55%,transparent_80%,rgba(255,255,255,0.2)_100%)]"
          />
          <Snowflake
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 left-2.5 w-4 h-4 text-cyan-200/45 -rotate-12"
          />
          <Snowflake
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 right-2.5 w-3.5 h-3.5 text-sky-100/45 rotate-12"
          />
          <Snowflake
            aria-hidden="true"
            className="pointer-events-none absolute bottom-12 left-2.5 w-3.5 h-3.5 text-cyan-100/35 rotate-45"
          />
          <Snowflake
            aria-hidden="true"
            className="pointer-events-none absolute bottom-12 right-2.5 w-4 h-4 text-cyan-200/40 -rotate-45"
          />
        </>
      )}

      {/* Top metallic gleam */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent to-transparent ${
          isFrozen ? 'via-cyan-100/95 h-0.5' : 'via-amber-300/70'
        }`}
      />

      {/* Corner studio brackets */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-2 left-2 w-2.5 h-2.5 border-t border-l rounded-tl-xs ${
          isFrozen ? 'border-cyan-100/90' : 'border-cyan-400/50'
        }`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-2 right-2 w-2.5 h-2.5 border-t border-r rounded-tr-xs ${
          isFrozen ? 'border-cyan-100/90' : 'border-amber-400/50'
        }`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-2 left-2 w-2.5 h-2.5 border-b border-l rounded-bl-xs ${
          isFrozen ? 'border-cyan-100/90' : 'border-amber-400/50'
        }`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-2 right-2 w-2.5 h-2.5 border-b border-r rounded-br-xs ${
          isFrozen ? 'border-cyan-100/90' : 'border-cyan-400/50'
        }`}
      />

      <div
        className={`relative z-10 text-[9px] sm:text-[10px] font-mono font-bold uppercase tracking-[0.18em] flex items-center gap-1 whitespace-nowrap ${
          isFrozen ? 'text-cyan-100' : 'text-slate-400'
        }`}
      >
        {isFrozen ? (
          <>
            <Snowflake className="w-3 h-3 text-cyan-200 shrink-0" />
            <span>Congelado · {freezeSecondsLeft}s</span>
          </>
        ) : isFinal5 ? (
          '¡Clímax Final!'
        ) : (
          'Reloj Plató'
        )}
      </div>

      <motion.div
        animate={
          isFrozen
            ? { scale: 1, rotate: 0 }
            : isFinal5 && !prefersReducedMotion
              ? { scale: [1, 1.12, 0.97, 1.1, 1], rotate: [0, -3, 3, -2, 0] }
              : isClimaxBuildup && !prefersReducedMotion
                ? { scale: [1, 1.06, 1] }
                : isUrgent && !prefersReducedMotion
                  ? { scale: [1, 1.05, 1] }
                  : { scale: 1 }
        }
        transition={{
          duration: isFinal5 ? 0.44 : isClimaxBuildup ? 0.52 : 0.65,
          repeat: !isFrozen && (isFinal5 || isClimaxBuildup || isUrgent) ? Infinity : 0,
          ease: 'easeInOut',
        }}
        className="relative z-10 w-18 h-18 sm:w-22 sm:h-22 lg:w-24 lg:h-24 flex items-center justify-center"
      >
        {/* Rotating outer decorative chronometer tick ring */}
        {!prefersReducedMotion && (
          <motion.svg
            aria-hidden="true"
            animate={
              isRoundActive && !isPaused && !isFrozen
                ? { rotate: 360 }
                : { rotate: 0 }
            }
            transition={{
              duration: isFinal5 ? 5 : isClimaxBuildup ? 11 : 24,
              repeat: isRoundActive && !isPaused && !isFrozen ? Infinity : 0,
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
              strokeWidth={isFrozen || isFinal5 ? '2.5' : '1.5'}
              strokeDasharray={isFrozen ? '3 4' : isFinal5 ? '4 5' : '2 7'}
              className={
                isFrozen
                  ? 'text-cyan-200/85'
                  : isFinal5
                    ? 'text-amber-300/90'
                    : isUrgent
                      ? 'text-rose-400/60'
                      : 'text-cyan-400/35'
              }
              fill="transparent"
            />
          </motion.svg>
        )}

        <svg className="w-16 h-16 sm:w-20 sm:h-20 lg:w-21 lg:h-21 -rotate-90" viewBox="0 0 104 104">
          <circle
            cx="52"
            cy="52"
            r={radius}
            stroke="currentColor"
            strokeWidth="7"
            className={isFrozen ? 'text-cyan-950/90' : 'text-slate-800/90'}
            fill={isFrozen ? 'rgba(165, 243, 252, 0.08)' : 'transparent'}
          />
          <circle
            cx="52"
            cy="52"
            r={radius}
            stroke="currentColor"
            strokeWidth="7"
            strokeLinecap="round"
            className={`${
              isFrozen
                ? 'text-cyan-300 drop-shadow-[0_0_12px_rgba(103,232,249,0.9)]'
                : configuredTime === 0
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
            isFrozen
              ? false
              : isFinal5
                ? { scale: 1.65, rotate: -6 }
                : isUrgent || isClimaxBuildup
                  ? { scale: 1.25 }
                  : false
          }
          animate={{ scale: 1, rotate: 0 }}
          transition={{
            type: 'spring',
            stiffness: isFinal5 ? 520 : 400,
            damping: isFinal5 ? 12 : 18,
          }}
          className={`absolute font-mono font-extrabold text-xl sm:text-2xl lg:text-3xl tabular-nums ${
            isFrozen
              ? 'text-cyan-100 drop-shadow-[0_0_16px_rgba(165,243,252,0.95)]'
              : isFinal5
                ? 'text-amber-200 drop-shadow-[0_0_18px_rgba(244,63,94,0.95)]'
                : isUrgent
                  ? 'text-rose-400 drop-shadow-[0_0_12px_rgba(244,63,94,0.65)]'
                  : 'text-white'
          }`}
        >
          {configuredTime === 0 ? '∞' : timeLeft}
        </motion.span>
      </motion.div>

      <div className="flex items-center gap-1.5 relative z-10">
        <button
          type="button"
          onClick={onTogglePause}
          disabled={!isRoundActive}
          className={`inline-flex items-center justify-center gap-1 min-h-[34px] sm:min-h-[38px] px-2.5 py-1 rounded-xl disabled:opacity-40 disabled:pointer-events-none text-[11px] sm:text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
            isFrozen
              ? 'bg-cyan-950/90 hover:bg-cyan-900/90 text-cyan-100 border-cyan-300/45'
              : 'bg-slate-900/90 hover:bg-slate-800 text-cyan-200 border-cyan-500/30'
          }`}
        >
          {isPaused ? (
            <>
              <Play className="w-3 h-3" />
              <span className="hidden sm:inline">Reanudar</span>
            </>
          ) : (
            <>
              <Pause className="w-3 h-3" />
              <span className="hidden sm:inline">Pausar</span>
            </>
          )}
        </button>

        {allowExtraTime && (
          <button
            type="button"
            onClick={() => onAddExtraTime(extraSeconds)}
            disabled={!isRoundActive || configuredTime === 0 || extraUsed}
            title={`Comodín: añadir ${extraSeconds} segundos a esta ronda`}
            className="inline-flex items-center justify-center gap-0.5 min-h-[34px] sm:min-h-[38px] px-2.5 py-1 rounded-xl bg-slate-900/90 hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none text-[11px] sm:text-xs font-semibold text-amber-300 border border-amber-500/35 whitespace-nowrap tabular-nums transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>{extraSeconds}s</span>
          </button>
        )}
      </div>

      {/* Bottom frost progress bar during Congelar */}
      {isFrozen && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-cyan-950/90"
        >
          <div
            className="h-full bg-gradient-to-r from-cyan-300 via-sky-200 to-cyan-300 transition-all duration-500 ease-linear"
            style={{
              width: `${Math.max(0, Math.min(100, (freezeSecondsLeft / 8) * 100))}%`,
            }}
          />
        </div>
      )}
    </motion.div>
  );
}
