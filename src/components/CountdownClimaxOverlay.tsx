import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { soundEngine } from '../engine/sound';

interface CountdownClimaxOverlayProps {
  active: boolean;
  timeLeft: number;
  configuredTime: number;
  enabled?: boolean;
  playSoundOnFlash?: boolean;
}

export function getCountdownClimaxStageClass(params: {
  active: boolean;
  timeLeft: number;
  configuredTime: number;
  enabled?: boolean;
  reducedMotion?: boolean;
}): string {
  const {
    active,
    timeLeft,
    configuredTime,
    enabled = true,
    reducedMotion = false,
  } = params;
  if (!enabled || reducedMotion || !active || configuredTime === 0 || timeLeft <= 0) {
    return '';
  }
  if (timeLeft <= 5) return 'climax-final-5s';
  if (timeLeft === 6) return 'climax-buildup-3';
  if (timeLeft === 7) return 'climax-buildup-2';
  if (timeLeft === 8) return 'climax-buildup-1';
  return '';
}

export function CountdownClimaxOverlay({
  active,
  timeLeft,
  configuredTime,
  enabled = true,
  playSoundOnFlash = true,
}: CountdownClimaxOverlayProps) {
  const prefersReducedMotion = useReducedMotion();
  const [flashBurstKey, setFlashBurstKey] = useState(0);
  const [flashVisible, setFlashVisible] = useState(false);
  const prevTimeRef = useRef<number>(timeLeft);
  const flashedRoundRef = useRef(false);

  const isRunning =
    enabled &&
    !prefersReducedMotion &&
    active &&
    configuredTime > 0 &&
    timeLeft > 0;

  // Reset per-round flash latch when timer goes back above 5s or round stops
  useEffect(() => {
    if (!active || timeLeft > 5 || timeLeft <= 0) {
      flashedRoundRef.current = false;
    }
  }, [active, timeLeft]);

  // Trigger brief oversaturated screen flash right when hitting 5 seconds remaining
  useEffect(() => {
    const prev = prevTimeRef.current;
    prevTimeRef.current = timeLeft;
    if (!isRunning) return;
    if (timeLeft <= 5 && prev > 5 && !flashedRoundRef.current) {
      flashedRoundRef.current = true;
      setFlashBurstKey((k) => k + 1);
      setFlashVisible(true);
      if (playSoundOnFlash) {
        soundEngine.play('climaxFlash');
      }
      const timer = window.setTimeout(() => {
        setFlashVisible(false);
      }, 460);
      return () => window.clearTimeout(timer);
    }
  }, [isRunning, timeLeft, playSoundOnFlash]);

  if (typeof document === 'undefined' || !isRunning) return null;

  // 3 seconds before 5s: timeLeft = 8, 7, 6 (progress 0.3 -> 0.6 -> 0.92)
  const isBuildup = timeLeft > 5 && timeLeft <= 8;
  const buildupIntensity =
    timeLeft === 8 ? 0.3 : timeLeft === 7 ? 0.62 : timeLeft === 6 ? 0.94 : 0;
  const isFinal5 = timeLeft <= 5;

  if (!isBuildup && !isFinal5 && !flashVisible) return null;

  return createPortal(
    <>
      {/* 3-second progressive buildup vignette & saturation ramp (8s -> 7s -> 6s) */}
      {isBuildup && (
        <motion.div
          key={`buildup_${timeLeft}`}
          aria-hidden="true"
          initial={{ opacity: Math.max(0.15, buildupIntensity - 0.25) }}
          animate={{ opacity: buildupIntensity }}
          transition={{ duration: 0.55, ease: 'easeOut' }}
          className="pointer-events-none fixed inset-0 z-[45]"
          style={{
            background: `radial-gradient(circle at 50% 50%, transparent ${72 - buildupIntensity * 22}%, rgba(251, 191, 36, ${0.14 * buildupIntensity}) ${84 - buildupIntensity * 10}%, rgba(244, 63, 94, ${0.34 * buildupIntensity}) 100%)`,
            backdropFilter: `saturate(${1 + buildupIntensity * 0.55}) brightness(${1 + buildupIntensity * 0.14})`,
          }}
        />
      )}

      {/* Brief oversaturated fullscreen flash at 5 seconds remaining */}
      <AnimatePresence>
        {flashVisible && (
          <motion.div
            key={`climax_flash_${flashBurstKey}`}
            aria-hidden="true"
            initial={{ opacity: 0.98, scale: 1.04 }}
            animate={{ opacity: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.44, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none fixed inset-0 z-[68]"
            style={{
              background:
                'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.98) 0%, rgba(254,240,138,0.94) 38%, rgba(34,211,238,0.9) 72%, rgba(244,63,94,0.88) 100%)',
              mixBlendMode: 'screen',
              backdropFilter: 'brightness(2.5) saturate(3.1) contrast(1.35)',
            }}
          />
        )}
      </AnimatePresence>

      {/* Final 5s exaggerated stage beams, shockwave pulses & countdown flare */}
      {isFinal5 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[45] overflow-hidden"
        >
          {/* Saturated pulsing border frame */}
          <motion.div
            key={`frame_${timeLeft}`}
            initial={{ opacity: 0.95, scale: 1.01 }}
            animate={{ opacity: [0.9, 0.45, 0.85], scale: [1.01, 1, 1.006] }}
            transition={{ duration: 0.48, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute inset-0 border-4 border-rose-500/80 shadow-[inset_0_0_90px_rgba(244,63,94,0.52),inset_0_0_140px_rgba(251,191,36,0.28)]"
          />

          {/* Sweeping diagonal studio spotlight beams */}
          <motion.div
            animate={{ rotate: [-14, 14, -14], opacity: [0.22, 0.45, 0.22] }}
            transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute -top-1/3 -left-1/4 w-[70vw] h-[160vh] bg-gradient-to-r from-transparent via-amber-300/18 to-transparent blur-xl"
          />
          <motion.div
            animate={{ rotate: [14, -14, 14], opacity: [0.22, 0.45, 0.22] }}
            transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute -top-1/3 -right-1/4 w-[70vw] h-[160vh] bg-gradient-to-r from-transparent via-rose-400/20 to-transparent blur-xl"
          />

          {/* Exaggerated beat-synced shockwave ring in center */}
          <motion.div
            key={`shock_${timeLeft}`}
            initial={{ scale: 0.35, opacity: 0.85 }}
            animate={{ scale: 2.1, opacity: 0 }}
            transition={{ duration: 0.88, ease: [0.12, 0.9, 0.24, 1] }}
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 rounded-full border-4 border-amber-300/80 shadow-[0_0_48px_rgba(251,191,36,0.65)]"
          />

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
