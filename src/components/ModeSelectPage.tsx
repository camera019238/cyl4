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
  return (
    <motion.div
      key="dedicated-modes-page"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -22, scale: 0.98 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className={`relative min-h-screen flex flex-col bg-[#050A14] studio-theme-${studioTheme} overflow-x-hidden`}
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
      <header className="relative z-10 h-16 px-4 sm:px-6 border-b border-slate-800/80 bg-[#070D19]/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              soundEngine.play('tick');
              onBackToLobby();
            }}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 text-sm font-bold whitespace-nowrap cursor-pointer transition-colors"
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

      {/* Square Mode Tiles Across the Screen */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col justify-center gap-5">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-[#0B162C]/85 border border-cyan-500/40 rounded-2xl px-4 py-3 sm:px-5 shadow-[0_8px_28px_rgba(34,211,238,0.12)]">
          <div className="flex items-center gap-3 text-center sm:text-left">
            <div className="hidden sm:flex w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/50 items-center justify-center text-cyan-300 shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <div className="font-display font-extrabold text-sm sm:text-base text-white">
                ¿Prefieres jugar en solitario?
              </div>
              <p className="text-xs text-slate-300">
                Salta a la edición individual en <span className="font-mono text-cyan-300">cyl4.pages.dev</span>
              </p>
            </div>
          </div>
          <a
            href="https://cyl4.pages.dev"
            target="_top"
            rel="noopener noreferrer"
            onClick={() => soundEngine.play('tick')}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 text-slate-950 font-display font-black text-sm whitespace-nowrap shrink-0 shadow-[0_6px_22px_rgba(34,211,238,0.3)] transition-transform hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
          >
            <Globe className="w-4 h-4 shrink-0" />
            <span>Ir a Solitario</span>
            <ArrowUpRight className="w-4 h-4 shrink-0" />
          </a>
        </div>

        <p className="text-center text-xs sm:text-sm text-slate-300">
          O pulsa cualquier cuadro para entrar directamente al plató en esa modalidad.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
          {GAME_MODES_CATALOG.map((item, idx) => {
            const Icon = item.icon;
            const style = ACCENT_STYLES[item.accent];
            const isLastSelected = selectedMode === item.id;

            return (
              <motion.button
                key={item.id}
                type="button"
                initial={{ opacity: 0, scale: 0.9, y: 16 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  y: 0,
                  transition: {
                    type: 'spring',
                    stiffness: 300,
                    damping: 22,
                    delay: idx * 0.03,
                  },
                }}
                whileHover={{ y: -4, scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => onSelectAndPlay(item.id)}
                className={`group relative overflow-hidden rounded-2xl border p-4 sm:p-5 bg-gradient-to-b ${style.glow} ${
                  isLastSelected
                    ? 'border-cyan-300 ring-1 ring-cyan-400/50 shadow-[0_0_28px_rgba(34,211,238,0.22)]'
                    : style.border
                } sm:aspect-square min-h-[168px] flex flex-col justify-between text-left transition-all cursor-pointer broadcast-card`}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-60 group-hover:opacity-100"
                />

                <div className="flex items-start justify-between gap-2 w-full">
                  <div
                    className={`w-11 h-11 sm:w-12 sm:h-12 rounded-xl border flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${style.iconBg}`}
                  >
                    <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>

                  <span
                    className={`text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-md whitespace-nowrap ${style.tag}`}
                  >
                    {item.tag}
                  </span>
                </div>

                <div className="space-y-1.5 my-auto pt-3">
                  <h2 className="font-display font-extrabold text-base sm:text-xl text-white tracking-tight leading-tight">
                    {item.label}
                  </h2>
                  <p className="text-[11px] sm:text-xs text-slate-300/90 leading-relaxed line-clamp-3">
                    {item.desc}
                  </p>
                </div>

                <div className="pt-2.5 mt-2 border-t border-white/10 flex items-center justify-between text-xs font-bold text-cyan-300 group-hover:text-amber-300 transition-colors">
                  <span>Jugar ahora</span>
                  <Play className="w-3.5 h-3.5 fill-current transition-transform group-hover:translate-x-1" />
                </div>
              </motion.button>
            );
          })}
        </div>
      </main>
    </motion.div>
  );
}
