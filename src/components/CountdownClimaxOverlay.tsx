import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { soundEngine } from '../engine/sound';

export type ClimaxPhase = 'cifras' | 'letras';

export function getClimaxThresholdSeconds(phase?: ClimaxPhase): number {
  return phase === 'letras' ? 5 : 4;
}

interface CountdownClimaxOverlayProps {
  active: boolean;
  timeLeft: number;
  configuredTime: number;
  phase?: ClimaxPhase;
  enabled?: boolean;
  playSoundOnFlash?: boolean;
}

export function getCountdownClimaxStageClass(params: {
  active: boolean;
  timeLeft: number;
  configuredTime: number;
  phase?: ClimaxPhase;
  enabled?: boolean;
  reducedMotion?: boolean;
}): string {
  const {
    active,
    timeLeft,
    configuredTime,
    phase,
    enabled = true,
    reducedMotion = false,
  } = params;
  if (!enabled || reducedMotion || !active || configuredTime === 0 || timeLeft <= 0) {
    return '';
  }
  const threshold = getClimaxThresholdSeconds(phase);
  if (timeLeft <= threshold) return 'climax-final-4s';
  if (timeLeft === threshold + 1) return 'climax-buildup-3';
  if (timeLeft === threshold + 2) return 'climax-buildup-2';
  if (timeLeft === threshold + 3) return 'climax-buildup-1';
  return '';
}

export function CountdownClimaxOverlay({
  active,
  timeLeft,
  configuredTime,
  phase,
  enabled = true,
  playSoundOnFlash = true,
}: CountdownClimaxOverlayProps) {
  const prefersReducedMotion = useReducedMotion();
  const [expProgress, setExpProgress] = useState(0);
  const prevTimeRef = useRef<number>(timeLeft);
  const cuePlayedRoundRef = useRef(false);
  const rampStartMsRef = useRef<number | null>(null);

  const threshold = getClimaxThresholdSeconds(phase);
  const durationMs = threshold * 1000;

  const isRunning =
    enabled &&
    !prefersReducedMotion &&
    active &&
    configuredTime > 0 &&
    timeLeft > 0;

  const isBuildup = isRunning && timeLeft > threshold && timeLeft <= threshold + 3;
  const isFinalClimax = isRunning && timeLeft <= threshold;

  // Reset per-round cue & exposure ramp whenever timer returns above threshold or round pauses/stops
  useEffect(() => {
    if (!active || timeLeft > threshold || timeLeft <= 0) {
      cuePlayedRoundRef.current = false;
      rampStartMsRef.current = null;
      setExpProgress(0);
    }
  }, [active, timeLeft, threshold]);

  // Play climax audio cue once when entering the final climax window (4s in Cifras, 5s in Letras)
  useEffect(() => {
    const prev = prevTimeRef.current;
    prevTimeRef.current = timeLeft;
    if (!isRunning) return;
    if (timeLeft <= threshold && prev > threshold && !cuePlayedRoundRef.current) {
      cuePlayedRoundRef.current = true;
      if (playSoundOnFlash) {
        soundEngine.play('climaxFlash');
      }
    }
  }, [isRunning, timeLeft, threshold, playSoundOnFlash]);

  // Continuous 60fps exponential exposure curve across the climax window (4s Cifras / 5s Letras -> 0s)
  useEffect(() => {
    if (!isFinalClimax) {
      rampStartMsRef.current = null;
      return;
    }

    if (rampStartMsRef.current === null) {
      const initialOffsetMs = Math.max(0, (threshold - timeLeft) * 1000);
      rampStartMsRef.current = performance.now() - initialOffsetMs;
    }

    let rafId = 0;
    const tick = (now: number) => {
      const start = rampStartMsRef.current ?? now;
      const elapsed = Math.max(0, Math.min(durationMs, now - start));
      const linear = elapsed / durationMs;
      // Pure normalized exponential ramp: e^(4.2 * t) - 1
      const exp = (Math.exp(4.2 * linear) - 1) / (Math.exp(4.2) - 1);
      setExpProgress(exp);
      if (elapsed < durationMs) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isFinalClimax, durationMs, threshold]);

  if (typeof document === 'undefined' || !isRunning) return null;
  if (!isBuildup && !isFinalClimax) return null;

  // Subtle anticipation vignette (without increasing exposure per second) 3s before climax
  const buildupIntensity =
    timeLeft === threshold + 3
      ? 0.25
      : timeLeft === threshold + 2
        ? 0.55
        : timeLeft === threshold + 1
          ? 0.85
          : 0;

  // Smooth continuous exponential exposure values over the final seconds
  const exposureBrightness = 1 + expProgress * 1.18; // 1.00 -> 2.18 exponentially
  const exposureSaturate = 1 + expProgress * 1.45;   // 1.00 -> 2.45 exponentially
  const exposureContrast = 1 + expProgress * 0.22;   // 1.00 -> 1.22 exponentially
  const flareOpacity = Math.min(0.78, expProgress * 0.78);

  return createPortal(
    <>
      {isBuildup && (
        <motion.div
          key={`buildup_${timeLeft}`}
          aria-hidden="true"
          initial={{ opacity: Math.max(0.12, buildupIntensity - 0.2) }}
          animate={{ opacity: buildupIntensity }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
          className="pointer-events-none fixed inset-0 z-[45]"
          style={{
            background: `radial-gradient(circle at 50% 50%, transparent ${74 - buildupIntensity * 18}%, rgba(251, 191, 36, ${0.1 * buildupIntensity}) ${86 - buildupIntensity * 8}%, rgba(244, 63, 94, ${0.26 * buildupIntensity}) 100%)`,
          }}
        />
      )}

      {/* Final climax exaggerated stage beams, shockwave pulses, and continuous exponential exposure */}
      {isFinalClimax && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[45] overflow-hidden"
        >
          {/* Smooth continuous exponential exposure filter layer */}
          <div
            className="absolute inset-0"
            style={{
              backdropFilter: `brightness(${exposureBrightness.toFixed(3)}) saturate(${exposureSaturate.toFixed(3)}) contrast(${exposureContrast.toFixed(3)})`,
            }}
          />

          {/* Exponential additive overexposure bloom */}
          <div
            className="absolute inset-0"
            style={{
              opacity: flareOpacity,
              mixBlendMode: 'screen',
              background:
                'radial-gradient(circle at 50% 48%, rgba(255,255,255,0.88) 0%, rgba(254,240,138,0.68) 38%, rgba(34,211,238,0.42) 72%, rgba(244,63,94,0.45) 100%)',
            }}
          />

          {/* Saturated pulsing border frame */}
          <motion.div
            key={`frame_${timeLeft}`}
            initial={{ opacity: 0.95, scale: 1.01 }}
            animate={{ opacity: [0.9, 0.48, 0.88], scale: [1.01, 1, 1.006] }}
            transition={{ duration: 0.44, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute inset-0 border-4 border-rose-500/80 shadow-[inset_0_0_90px_rgba(244,63,94,0.52),inset_0_0_140px_rgba(251,191,36,0.28)]"
          />

          {/* Sweeping diagonal studio spotlight beams */}
          <motion.div
            animate={{ rotate: [-14, 14, -14], opacity: [0.24, 0.48, 0.24] }}
            transition={{ duration: 1.0, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute -top-1/3 -left-1/4 w-[70vw] h-[160vh] bg-gradient-to-r from-transparent via-amber-300/20 to-transparent blur-xl"
          />
          <motion.div
            animate={{ rotate: [14, -14, 14], opacity: [0.24, 0.48, 0.24] }}
            transition={{ duration: 1.0, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute -top-1/3 -right-1/4 w-[70vw] h-[160vh] bg-gradient-to-r from-transparent via-rose-400/22 to-transparent blur-xl"
          />

          {/* Exaggerated beat-synced shockwave ring in center */}
          <AnimatePresence>
            <motion.div
              key={`shock_${timeLeft}`}
              initial={{ scale: 0.35, opacity: 0.85 }}
              animate={{ scale: 2.15, opacity: 0 }}
              transition={{ duration: 0.85, ease: [0.12, 0.9, 0.24, 1] }}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 rounded-full border-4 border-amber-300/80 shadow-[0_0_48px_rgba(251,191,36,0.65)]"
            />
          </AnimatePresence>

          {/* Floating hyped final-seconds TV pill */}
          <div className="absolute bottom-20 md:bottom-8 left-1/2 -translate-x-1/2">
            <motion.div
              key={`badge_${timeLeft}`}
              initial={{ scale: 1.9, y: 18, rotate: -6, opacity: 0 }}
              animate={{ scale: 1, y: 0, rotate: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 480, damping: 14 }}
              className="px-5 py-2 rounded-2xl bg-gradient-to-r from-rose-600 via-amber-500 to-rose-600 border-2 border-white/80 shadow-[0_0_38px_rgba(244,63,94,0.85)] flex items-center gap-2.5"
            >
              <span className="text-xs font-mono font-black uppercase tracking-[0.2em] text-white">
                ¡Recta final!
              </span>
              <span className="text-2xl font-mono font-black text-white tabular-nums drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]">
                {timeLeft}s
              </span>
            </motion.div>
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}
