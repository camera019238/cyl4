import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { soundEngine } from '../engine/sound';

interface SimbolosPromoBannerProps {
  compact?: boolean;
  variant?: number;
}

interface PromoSiteItem {
  badge: string;
  glyphs: string;
  headline: string;
  href: string;
  sub: string;
  cta: string;
  headlineFontClass: string;
  bodyFontClass: string;
  gradientClass: string;
  borderClass: string;
  badgeClass: string;
  ctaClass: string;
}

const PROMO_SITES: PromoSiteItem[] = [
  {
    badge: 'CatálogoSímbolos',
    glyphs: '✦ ∑ Ω ∞ ★',
    headline: 'simbolos.pages.dev',
    href: 'https://simbolos.pages.dev',
    sub: 'Miles de símbolos, glifos, flechas y caracteres especiales listos para copiar en dos clics.',
    cta: 'Abrir Símbolos',
    headlineFontClass: 'font-syne',
    bodyFontClass: 'font-syne',
    gradientClass: 'from-[#180d2c] via-[#121a3a] to-[#0f2438]',
    borderClass: 'border-fuchsia-400/45 shadow-[0_10px_32px_rgba(192,38,211,0.18)]',
    badgeClass: 'bg-amber-400/15 border-amber-300/40 text-amber-200',
    ctaClass: 'from-fuchsia-500 to-amber-400 shadow-[0_4px_18px_rgba(217,70,239,0.3)]',
  },
  {
    badge: 'Regla de Ruffini',
    glyphs: 'x³ + 2x² - 5',
    headline: 'ruffinilab.pages.dev',
    href: 'https://ruffinilab.pages.dev',
    sub: 'Resuelve y practica la regla de Ruffini paso a paso con raíces racionales y teoremas de 3º ESO.',
    cta: 'Abrir RuffiniLab',
    headlineFontClass: 'font-[Space_Grotesk]',
    bodyFontClass: 'font-[Space_Grotesk]',
    gradientClass: 'from-[#062119] via-[#0c1d2e] to-[#0a1829]',
    borderClass: 'border-emerald-400/45 shadow-[0_10px_32px_rgba(16,185,129,0.18)]',
    badgeClass: 'bg-emerald-400/15 border-emerald-300/40 text-emerald-200',
    ctaClass: 'from-emerald-400 to-cyan-400 shadow-[0_4px_18px_rgba(16,185,129,0.3)]',
  },
  {
    badge: 'Matemáticas y Código',
    glyphs: '{ fx } py/js',
    headline: 'mathcodelab.pages.dev',
    href: 'https://mathcodelab.pages.dev',
    sub: 'Calculadora simbólica, gráficas 2D, Python en el navegador, JavaScript y matrices en una PWA.',
    cta: 'Abrir MathCodeLab',
    headlineFontClass: 'font-[Space_Mono]',
    bodyFontClass: 'font-[JetBrains_Mono]',
    gradientClass: 'from-[#0d1433] via-[#171238] to-[#0d2236]',
    borderClass: 'border-indigo-400/45 shadow-[0_10px_32px_rgba(99,102,241,0.2)]',
    badgeClass: 'bg-indigo-400/15 border-indigo-300/40 text-indigo-200',
    ctaClass: 'from-indigo-400 to-cyan-400 shadow-[0_4px_18px_rgba(99,102,241,0.3)]',
  },
  {
    badge: 'Universo de Calculadoras',
    glyphs: '∫ π √ Δ %',
    headline: 'mateverso2026.pages.dev',
    href: 'https://mateverso2026.pages.dev',
    sub: 'Ecuaciones, áreas, porcentajes, trigonometría y derivadas reunidas en una sola página.',
    cta: 'Ir a Mateverso',
    headlineFontClass: 'font-[Bricolage_Grotesque]',
    bodyFontClass: 'font-[Plus_Jakarta_Sans]',
    gradientClass: 'from-[#1f1208] via-[#1c132d] to-[#0f1f38]',
    borderClass: 'border-amber-400/45 shadow-[0_10px_32px_rgba(245,158,11,0.18)]',
    badgeClass: 'bg-amber-400/15 border-amber-300/40 text-amber-200',
    ctaClass: 'from-amber-400 to-orange-400 shadow-[0_4px_18px_rgba(245,158,11,0.3)]',
  },
  {
    badge: 'Física y Química',
    glyphs: 'm/s ⇄ km/h',
    headline: 'uniconverter.pages.dev',
    href: 'https://uniconverter.pages.dev',
    sub: 'Conversor completo con más de 500 unidades y todas las magnitudes esenciales de clase.',
    cta: 'Convertir unidades',
    headlineFontClass: 'font-[Outfit]',
    bodyFontClass: 'font-[Outfit]',
    gradientClass: 'from-[#07202b] via-[#0e1934] to-[#1a1333]',
    borderClass: 'border-cyan-400/45 shadow-[0_10px_32px_rgba(34,211,238,0.18)]',
    badgeClass: 'bg-cyan-400/15 border-cyan-300/40 text-cyan-200',
    ctaClass: 'from-cyan-400 to-sky-400 shadow-[0_4px_18px_rgba(34,211,238,0.3)]',
  },
  {
    badge: 'Dibujo Offline PWA',
    glyphs: '✎ ▢ ○ ↶',
    headline: 'pizarra.pages.dev',
    href: 'https://pizarra.pages.dev',
    sub: 'Pizarra digital rápida para dibujar lo que quieras e instalar como app incluso sin internet.',
    cta: 'Abrir Pizarra',
    headlineFontClass: 'font-[Fraunces]',
    bodyFontClass: 'font-[Plus_Jakarta_Sans]',
    gradientClass: 'from-[#240d22] via-[#161533] to-[#0d2136]',
    borderClass: 'border-pink-400/45 shadow-[0_10px_32px_rgba(244,114,182,0.18)]',
    badgeClass: 'bg-pink-400/15 border-pink-300/40 text-pink-200',
    ctaClass: 'from-pink-400 to-amber-300 shadow-[0_4px_18px_rgba(244,114,182,0.28)]',
  },
  {
    badge: 'Exclusivo Chromebook',
    glyphs: '</> .py .ts',
    headline: 'pwacodigo.pages.dev',
    href: 'https://pwacodigo.pages.dev',
    sub: 'Abre archivos de código y extensiones poco comunes en Chromebook sin complicaciones.',
    cta: 'Ver PWA Código',
    headlineFontClass: 'font-[JetBrains_Mono]',
    bodyFontClass: 'font-[Space_Grotesk]',
    gradientClass: 'from-[#0d1f26] via-[#0f172a] to-[#1e1b4b]',
    borderClass: 'border-sky-400/45 shadow-[0_10px_32px_rgba(56,189,248,0.18)]',
    badgeClass: 'bg-sky-400/15 border-sky-300/40 text-sky-200',
    ctaClass: 'from-sky-400 to-indigo-400 shadow-[0_4px_18px_rgba(56,189,248,0.28)]',
  },
  {
    badge: "Jesse's Utilities",
    glyphs: '🚂 7 apps',
    headline: 'jessesutils.pages.dev',
    href: 'https://jessesutils.pages.dev',
    sub: 'Portal con todas las utilidades de matemáticas, código y estudio creadas por Jesse He.',
    cta: 'Explorar portal',
    headlineFontClass: 'font-[Bricolage_Grotesque]',
    bodyFontClass: 'font-[Outfit]',
    gradientClass: 'from-[#0b1f29] via-[#131b36] to-[#241335]',
    borderClass: 'border-teal-400/45 shadow-[0_10px_32px_rgba(45,212,191,0.18)]',
    badgeClass: 'bg-teal-400/15 border-teal-300/40 text-teal-200',
    ctaClass: 'from-teal-400 to-cyan-400 shadow-[0_4px_18px_rgba(45,212,191,0.28)]',
  },
];

export function SimbolosPromoBanner({
  compact = false,
  variant = 0,
}: SimbolosPromoBannerProps) {
  const prefersReducedMotion = useReducedMotion();
  const seedRef = useRef<number>(Math.floor(Math.random() * PROMO_SITES.length));
  const [index, setIndex] = useState<number>(
    () => (seedRef.current + Math.abs(variant)) % PROMO_SITES.length,
  );
  const firstVariantRunRef = useRef(true);

  useEffect(() => {
    if (firstVariantRunRef.current) {
      firstVariantRunRef.current = false;
      return;
    }
    setIndex((prev) => {
      const candidate = (seedRef.current + Math.abs(variant)) % PROMO_SITES.length;
      return candidate === prev ? (prev + 1) % PROMO_SITES.length : candidate;
    });
  }, [variant]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % PROMO_SITES.length);
    }, 9500);
    return () => window.clearInterval(id);
  }, []);

  const item = PROMO_SITES[index];

  const handleStep = (e: React.MouseEvent, delta: number) => {
    e.preventDefault();
    e.stopPropagation();
    soundEngine.play('tick');
    setIndex((prev) => (prev + delta + PROMO_SITES.length) % PROMO_SITES.length);
  };

  return (
    <motion.a
      href={item.href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => soundEngine.play('hint')}
      whileHover={prefersReducedMotion ? undefined : { scale: 1.01, y: -2 }}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.99 }}
      className={`group relative overflow-hidden flex items-center justify-between gap-2.5 rounded-2xl border ${item.borderClass} bg-gradient-to-r ${item.gradientClass} hover:border-amber-300/75 transition-colors cursor-pointer ${
        compact ? 'px-3 py-1.5 sm:py-2' : 'px-5 py-4 sm:px-6'
      }`}
    >
      {!prefersReducedMotion && (
        <motion.span
          aria-hidden="true"
          animate={{ x: ['-150%', '240%'] }}
          transition={{
            duration: 3.2,
            repeat: Infinity,
            repeatDelay: 2.2,
            ease: 'easeInOut',
          }}
          className="pointer-events-none absolute inset-y-0 w-24 -skew-x-20 bg-gradient-to-r from-transparent via-white/10 to-transparent"
        />
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={item.headline}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
          transition={{ duration: 0.22 }}
          className="relative z-10 flex items-center gap-2.5 min-w-0 flex-1"
        >
          <div
            aria-hidden="true"
            className={`${item.headlineFontClass} hidden sm:block shrink-0 ${
              compact ? 'px-2.5 py-1 text-xs' : 'px-3 py-2 text-sm sm:text-base'
            } rounded-xl bg-white/8 border border-white/15 text-amber-200 font-extrabold tracking-wide`}
          >
            {item.glyphs}
          </div>
          <div className="min-w-0 text-left space-y-0.5 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase tracking-wider shrink-0 ${item.badgeClass}`}
              >
                <Sparkles className="w-2.5 h-2.5" />
                <span>{item.badge}</span>
              </span>
              <span
                className={`${item.headlineFontClass} ${
                  compact ? 'text-xs sm:text-sm' : 'text-base sm:text-lg'
                } font-extrabold tracking-tight truncate bg-gradient-to-r from-white via-slate-100 to-amber-200 bg-clip-text text-transparent`}
              >
                {item.headline}
              </span>
            </div>
            <p
              className={`${item.bodyFontClass} ${
                compact
                  ? 'hidden md:block text-[11px] truncate'
                  : 'text-xs sm:text-sm leading-snug'
              } font-semibold text-slate-200/90`}
            >
              {item.sub}
            </p>
          </div>
        </motion.div>
      </AnimatePresence>

      <div className="relative z-10 flex items-center gap-1.5 shrink-0 ml-auto">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={(e) => handleStep(e, -1)}
            aria-label="Anuncio anterior"
            className="w-7 h-7 rounded-lg bg-slate-950/60 hover:bg-slate-900 border border-white/15 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => handleStep(e, 1)}
            aria-label="Siguiente anuncio"
            className="w-7 h-7 rounded-lg bg-slate-950/60 hover:bg-slate-900 border border-white/15 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <span
          className={`${item.headlineFontClass} inline-flex items-center gap-1 ${
            compact ? 'min-h-[32px] px-2.5 py-1 text-[11px]' : 'min-h-[38px] px-3.5 py-1.5 text-xs'
          } rounded-xl bg-gradient-to-r ${item.ctaClass} text-slate-950 font-extrabold uppercase tracking-wide shrink-0 group-hover:brightness-110 transition`}
        >
          <span>{item.cta}</span>
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
        </span>
      </div>
    </motion.a>
  );
}
