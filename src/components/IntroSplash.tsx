import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { FastForward, Play, Volume2 } from 'lucide-react';

import { soundEngine } from '../engine/sound';

interface IntroSplashProps {
  volume: number;
  soundEnabled: boolean;
  disableVideo?: boolean;
  onFinish: () => void;
}

const VIDEO_SRC = './assets/aistudio/cabecera.mp4';

export function IntroSplash({
  volume,
  disableVideo = false,
  onFinish,
}: IntroSplashProps) {
  const prefersReducedMotion = useReducedMotion();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const finishedRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [mutedFallback, setMutedFallback] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(15);
  const [hidingText, setHidingText] = useState(false);

  const safeVolume = Math.max(0.2, Math.min(1, volume || 0.75));

  const triggerHideAndEnter = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;

    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
      } catch {
        // Ignore pause error
      }
    }

    setHidingText(true);
    window.setTimeout(() => {
      onFinish();
    }, 520);
  }, [onFinish]);

  const startPlayback = useCallback(
    async (preferUnmuted = true) => {
      const video = videoRef.current;
      if (!video || finishedRef.current) return;

      video.volume = safeVolume;
      video.muted = !preferUnmuted;

      try {
        await video.play();
        setIsPlaying(true);
        setAutoplayBlocked(false);
        setMutedFallback(Boolean(video.muted));
      } catch {
        if (preferUnmuted) {
          try {
            video.muted = true;
            await video.play();
            setIsPlaying(true);
            setAutoplayBlocked(false);
            setMutedFallback(true);
            return;
          } catch {
            // Even muted autoplay was blocked
          }
        }
        setIsPlaying(false);
        setAutoplayBlocked(true);
      }
    },
    [safeVolume],
  );

  const handleUnmuteVideo = useCallback(async () => {
    const video = videoRef.current;
    if (!video || finishedRef.current) return;
    video.muted = false;
    video.volume = safeVolume;
    setMutedFallback(false);
    if (video.paused) {
      try {
        await video.play();
        setIsPlaying(true);
        setAutoplayBlocked(false);
      } catch {
        setAutoplayBlocked(true);
      }
    }
  }, [safeVolume]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = safeVolume;
    if (!mutedFallback) {
      video.muted = false;
    }
  }, [mutedFallback, safeVolume]);

  // If browser autoplay forced mute or paused playback, unlock audio on ANY pointer/key interaction
  useEffect(() => {
    if (!mutedFallback && !autoplayBlocked) return;

    const unlockFromGesture = () => {
      void handleUnmuteVideo();
    };

    window.addEventListener('pointerdown', unlockFromGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', unlockFromGesture, { capture: true, passive: true });
    window.addEventListener('keydown', unlockFromGesture, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockFromGesture, true);
      window.removeEventListener('touchstart', unlockFromGesture, true);
      window.removeEventListener('keydown', unlockFromGesture, true);
    };
  }, [autoplayBlocked, handleUnmuteVideo, mutedFallback]);

  useEffect(() => {
    if (disableVideo) {
      soundEngine.playCabecera(false);
      const id = window.setTimeout(() => {
        triggerHideAndEnter();
      }, 2200);
      return () => window.clearTimeout(id);
    }
    void startPlayback(true);
    // Start once on splash mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disableVideo]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        triggerHideAndEnter();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerHideAndEnter]);

  const elapsedSec = Math.round(progress * duration);
  const totalSec = Math.max(1, Math.round(duration));

  return (
    <motion.div
      key="intro-black-stage"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.46, ease: [0.22, 1, 0.36, 1] } }}
      className="fixed inset-0 z-[100] bg-black flex flex-col items-center justify-center p-6 overflow-hidden select-none"
    >
      {/* Fullscreen cabecera.mp4 video unless disabled for Chromebook CPU efficiency */}
      {!disableVideo && (
        <video
          ref={videoRef}
          src={VIDEO_SRC}
          playsInline
          preload="auto"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              setDuration(d);
            }
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            if (Number.isFinite(el.duration) && el.duration > 0) {
              setProgress(Math.min(1, el.currentTime / el.duration));
            }
          }}
          onPlay={() => {
            setIsPlaying(true);
            setAutoplayBlocked(false);
          }}
          onEnded={() => {
            setProgress(1);
            setIsPlaying(false);
            triggerHideAndEnter();
          }}
          onError={() => {
            setIsPlaying(false);
            setAutoplayBlocked(true);
          }}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
            hidingText ? 'opacity-0' : 'opacity-100'
          }`}
        />
      )}

      {/* Subtle readability vignette over the video */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/50"
      />

      {/* Main Centered Lockup: Cifras y Letras: Tu juego favorito + Omitir */}
      <AnimatePresence mode="wait">
        {!hidingText && (
          <motion.div
            key="intro-brand-lockup"
            initial={{ opacity: 0, scale: 0.88, y: 20 }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              transition: { type: 'spring', stiffness: 210, damping: 20 },
            }}
            exit={{
              opacity: 0,
              scale: 0.88,
              y: -26,
              filter: 'blur(8px)',
              transition: { duration: 0.44, ease: [0.4, 0, 0.2, 1] },
            }}
            className="relative z-10 flex flex-col items-center text-center max-w-xl w-full gap-6 mt-auto mb-4 sm:my-auto"
          >
            {/* Broadcast Emblem: 9 · Cifras y Letras · A */}
            <div className="flex items-center justify-center gap-3.5 sm:gap-5">
              <motion.div
                initial={{ rotate: -18, scale: 0.4, opacity: 0 }}
                animate={{ rotate: -6, scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.05 }}
                className="w-14 h-14 sm:w-18 sm:h-18 rounded-2xl bg-gradient-to-br from-cyan-400 to-sky-700 border-2 border-cyan-200/85 shadow-[0_0_32px_rgba(34,211,238,0.45)] flex items-center justify-center font-mono font-black text-2xl sm:text-3xl text-white"
              >
                9
              </motion.div>

              <div className="relative overflow-hidden px-5 py-2.5 sm:px-6 sm:py-3 rounded-2xl bg-slate-950/85 backdrop-blur-md border border-white/25 shadow-[0_0_40px_rgba(0,0,0,0.65)]">
                {!prefersReducedMotion && (
                  <motion.span
                    aria-hidden="true"
                    animate={{ x: ['-160%', '220%'] }}
                    transition={{
                      duration: 2.2,
                      repeat: Infinity,
                      repeatDelay: 1.4,
                      ease: 'easeInOut',
                    }}
                    className="pointer-events-none absolute inset-y-0 w-14 -skew-x-20 bg-gradient-to-r from-transparent via-white/30 to-transparent"
                  />
                )}
                <span className="relative font-display font-black text-xl sm:text-4xl tracking-tight whitespace-nowrap bg-gradient-to-r from-cyan-300 via-white to-amber-300 bg-clip-text text-transparent">
                  Cifras y Letras
                </span>
              </div>

              <motion.div
                initial={{ rotate: 18, scale: 0.4, opacity: 0 }}
                animate={{ rotate: 6, scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.1 }}
                className="w-14 h-14 sm:w-18 sm:h-18 rounded-2xl bg-gradient-to-br from-amber-300 to-amber-600 border-2 border-amber-100/90 shadow-[0_0_32px_rgba(245,158,11,0.45)] flex items-center justify-center font-display font-black text-2xl sm:text-3xl text-slate-950"
              >
                A
              </motion.div>
            </div>

            {/* Brand Headline */}
            <div className="space-y-1.5 px-4 py-2.5 rounded-2xl bg-black/50 backdrop-blur-sm border border-white/10">
              <h1 className="font-display font-black text-2xl sm:text-4xl tracking-tight text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.9)]">
                Cifras y Letras: <span className="text-amber-400">Tu juego favorito</span>
              </h1>
              <p className="text-[11px] sm:text-xs font-mono uppercase tracking-[0.26em] text-cyan-300/95">
                Plató v4 · Edición TV
              </p>
            </div>

            {/* Synchronized Video Progress */}
            <div className="w-full max-w-sm space-y-1.5 px-3 py-2 rounded-xl bg-black/55 backdrop-blur-sm border border-white/10">
              <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 via-white to-amber-400 transition-all duration-150"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-300 tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                  <span>
                    {autoplayBlocked
                      ? 'Pulsa para reproducir con sonido'
                      : mutedFallback
                        ? 'Toca la pantalla para activar sonido'
                        : isPlaying
                          ? 'Reproduciendo cabecera con sonido'
                          : 'Cargando vídeo de cabecera'}
                  </span>
                </span>
                <span>
                  0:{String(elapsedSec).padStart(2, '0')} / 0:
                  {String(totalSec).padStart(2, '0')}
                </span>
              </div>
            </div>

            {/* Controls: Sound / Play unlock + Omitir */}
            <div className="flex flex-wrap items-center justify-center gap-3">
              {autoplayBlocked && (
                <button
                  type="button"
                  onClick={() => void startPlayback(true)}
                  className="inline-flex items-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm whitespace-nowrap shrink-0 shadow-[0_0_24px_rgba(251,191,36,0.35)] transition-transform active:scale-95 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Reproducir cabecera</span>
                </button>
              )}

              {!autoplayBlocked && mutedFallback && (
                <button
                  type="button"
                  onClick={() => void handleUnmuteVideo()}
                  className="inline-flex items-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm whitespace-nowrap shrink-0 shadow-[0_0_24px_rgba(251,191,36,0.35)] transition-transform active:scale-95 cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Activar sonido</span>
                </button>
              )}

              <button
                type="button"
                onClick={triggerHideAndEnter}
                className="inline-flex items-center gap-2 min-h-[48px] px-6 py-2.5 rounded-xl bg-black/70 hover:bg-white/20 border border-white/30 text-white font-bold text-sm whitespace-nowrap shrink-0 backdrop-blur-md transition-transform active:scale-95 cursor-pointer"
              >
                <span>Omitir</span>
                <FastForward className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
