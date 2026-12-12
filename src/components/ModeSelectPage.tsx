import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, ArrowUpRight, Globe, Play, Sparkles } from 'lucide-react';
import { GAME_MODES_CATALOG, type GameModeCatalogItem } from '../engine/modes';
import { soundEngine } from '../engine/sound';
import type { GameMode, StudioThemeId } from '../engine/storage';

interface ModeSelectPageProps {
  selectedMode: GameMode;
  studioTheme: StudioThemeId;
  onSelectAndPlay: (mode: GameMode) => void;
  onBackToLobby: () => void;
}

const ACCENT_STYLES: Record<
  GameModeCatalogItem['accent'],
  {
    border: string;
    iconBg: string;
    tag: string;
    glow: string;
  }
> = {
  cyan: {
    border: 'hover:border-cyan-400/80 border-cyan-500/30',
    iconBg: 'bg-cyan-500/15 border-cyan-400/45 text-cyan-300',
    tag: 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/35',
    glow: 'from-cyan-500/15 via-[#0B162C] to-[#081020]',
  },
  amber: {
    border: 'hover:border-amber-400/85 border-amber-500/30',
    iconBg: 'bg-amber-500/15 border-amber-400/45 text-amber-300',
    tag: 'bg-amber-500/15 text-amber-300 border border-amber-400/35',
    glow: 'from-amber-500/15 via-[#0B162C] to-[#081020]',
  },
  emerald: {
    border: 'hover:border-emerald-400/80 border-emerald-500/30',
    iconBg: 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300',
    tag: 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/35',
    glow: 'from-emerald-500/15 via-[#0B162C] to-[#081020]',
  },
  rose: {
    border: 'hover:border-rose-400/80 border-rose-500/30',
    iconBg: 'bg-rose-500/15 border-rose-400/45 text-rose-300',
    tag: 'bg-rose-500/15 text-rose-300 border border-rose-400/35',
    glow: 'from-rose-500/15 via-[#0B162C] to-[#081020]',
  },
  violet: {
    border: 'hover:border-violet-400/80 border-violet-500/30',
    iconBg: 'bg-violet-500/15 border-violet-400/45 text-violet-300',
    tag: 'bg-violet-500/15 text-violet-300 border border-violet-400/35',
    glow: 'from-violet-500/15 via-[#0B162C] to-[#081020]',
  },
};

export function ModeSelectPage({
  selectedMode,
  studioTheme,
  onSelectAndPlay,
  onBackToLobby,
}: ModeSelectPageProps) {
  const [mobileGroup, setMobileGroup] = useState<0 | 1>(0);
  const halfIndex = Math.ceil(GAME_MODES_CATALOG.length / 2);

  return (
    <motion.div
      key="dedicated-modes-page"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -22, scale: 0.98 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className={`relative h-[100dvh] overflow-hidden flex flex-col bg-[#050A14] studio-theme-${studioTheme}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 studio-floor-grid opacity-45"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(14,116,144,0.22)_0%,transparent_55%),radial-gradient(ellipse_at_bottom,rgba(217,119,6,0.12)_0%,transparent_52%)]"
      />

      {/* Top Navigation Bar */}
      <header className="relative z-10 shrink-0 h-13 sm:h-14 px-3 sm:px-6 border-b border-slate-800/80 bg-[#070D19]/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              soundEngine.play('tick');
              onBackToLobby();
            }}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 sm:px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4 text-cyan-400" />
            <span>Volver</span>
          </button>

          <div className="flex items-center gap-2 text-center">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0 hidden sm:block" />
            <h1 className="font-display font-black text-base sm:text-xl tracking-tight text-white">
              Modos de Juego
            </h1>
          </div>

          <div className="font-mono text-xs font-bold text-cyan-300 tabular-nums whitespace-nowrap">
            {GAME_MODES_CATALOG.length} modalidades
          </div>
        </div>
      </header>

      {/* Proportional Mode Tiles Fitting Viewport Without Scroll */}
      <main className="relative z-10 flex-1 min-h-0 max-w-7xl w-full mx-auto px-3 sm:px-6 py-2.5 sm:py-3 flex flex-col gap-2 sm:gap-2.5 overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-2 bg-[#0B162C]/85 border border-cyan-500/40 rounded-xl px-3 py-1.5 sm:px-4 sm:py-2 shadow-[0_8px_24px_rgba(34,211,238,0.1)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="hidden sm:flex w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-400/50 items-center justify-center text-cyan-300 shrink-0">
              <Globe className="w-4 h-4" />
            </div>
            <div className="min-w-0 truncate">
              <span className="font-display font-extrabold text-xs sm:text-sm text-white mr-2">
                ¿Prefieres jugar en solitario?
              </span>
              <span className="hidden md:inline text-xs text-slate-300">
                Salta a <span className="font-mono text-cyan-300">cyl4.pages.dev</span> o elige un cuadro para entrar al plató.
              </span>
            </div>
          </div>
          <a
            href="https://cyl4.pages.dev"
            target="_top"
            rel="noopener noreferrer"
            onClick={() => soundEngine.play('tick')}
            className="inline-flex items-center justify-center gap-1.5 min-h-[34px] sm:min-h-[36px] px-3 sm:px-4 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 text-slate-950 font-display font-black text-xs whitespace-nowrap shrink-0 shadow-[0_4px_16px_rgba(34,211,238,0.28)] transition-transform hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span>Ir a Solitario</span>
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
          </a>
        </div>

        {/* Mobile Category Filter (2 x 4 per page on < sm so zero vertical scroll) */}
        <div className="sm:hidden shrink-0 grid grid-cols-2 gap-1.5 bg-slate-900/90 border border-slate-800 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => {
              soundEngine.play('tick');
              setMobileGroup(0);
            }}
            className={`min-h-[34px] rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
              mobileGroup === 0
                ? 'bg-cyan-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Clásicos (1–{halfIndex})
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.play('tick');
              setMobileGroup(1);
            }}
            className={`min-h-[34px] rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
              mobileGroup === 1
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Especiales ({halfIndex + 1}–{GAME_MODES_CATALOG.length})
          </button>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-2 grid-rows-4 sm:grid-cols-4 sm:grid-rows-4 gap-2 sm:gap-2.5 lg:gap-3">
          {GAME_MODES_CATALOG.map((item, idx) => {
            const Icon = item.icon;
            const style = ACCENT_STYLES[item.accent];
            const isLastSelected = selectedMode === item.id;
            const mobileVisible =
              mobileGroup === 0 ? idx < halfIndex : idx >= halfIndex;

            return (
              <motion.button
                key={item.id}
                type="button"
                initial={{ opacity: 0, scale: 0.94, y: 10 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  y: 0,
                  transition: {
                    type: 'spring',
                    stiffness: 300,
                    damping: 22,
                    delay: idx * 0.02,
                  },
                }}
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => onSelectAndPlay(item.id)}
                className={`${
                  mobileVisible ? 'flex' : 'hidden sm:flex'
                } group relative overflow-hidden rounded-xl sm:rounded-2xl border p-2.5 sm:p-3 lg:p-3.5 bg-gradient-to-b ${style.glow} ${
                  isLastSelected
                    ? 'border-cyan-300 ring-1 ring-cyan-400/50 shadow-[0_0_24px_rgba(34,211,238,0.22)]'
                    : style.border
                } h-full min-h-0 flex-col justify-between text-left transition-all cursor-pointer broadcast-card`}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-60 group-hover:opacity-100"
                />

                <div className="flex items-center justify-between gap-1.5 w-full shrink-0">
                  <div
                    className={`w-7 h-7 sm:w-8 sm:h-8 lg:w-9 lg:h-9 rounded-lg sm:rounded-xl border flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${style.iconBg}`}
                  >
                    <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5" />
                  </div>

                  <span
                    className={`text-[9px] sm:text-[10px] font-mono font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md whitespace-nowrap ${style.tag}`}
                  >
                    {item.tag}
                  </span>
                </div>

                <div className="space-y-0.5 my-auto min-h-0">
                  <h2 className="font-display font-extrabold text-xs sm:text-sm lg:text-base text-white tracking-tight leading-tight truncate">
                    {item.label}
                  </h2>
                  <p className="text-[10px] sm:text-[11px] text-slate-300/90 leading-snug line-clamp-2">
                    {item.desc}
                  </p>
                </div>

                <div className="pt-1 border-t border-white/10 flex items-center justify-between text-[10px] sm:text-[11px] font-bold text-cyan-300 group-hover:text-amber-300 transition-colors shrink-0">
                  <span>Jugar ahora</span>
                  <Play className="w-3 h-3 fill-current transition-transform group-hover:translate-x-0.5" />
                </div>
              </motion.button>
            );
          })}
        </div>
      </main>
    </motion.div>
  );
}
