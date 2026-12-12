import {
  Bomb,
  Bot,
  Calculator,
  Crown,
  Dices,
  Flame,
  Heart,
  KeyRound,
  Layers,
  ShieldAlert,
  Sparkles,
  Tv,
  Type,
  Users,
  Zap,
} from 'lucide-react';
import type { GameMode } from './storage';

export interface GameModeCatalogItem {
  id: GameMode;
  label: string;
  tag: string;
  desc: string;
  accent: 'cyan' | 'amber' | 'emerald' | 'rose' | 'violet';
  icon: typeof Tv;
}

export const GAME_MODES_CATALOG: GameModeCatalogItem[] = [
  {
    id: 'partida',
    label: 'Partida TV',
    tag: 'Clásico',
    desc: 'Alterna rondas oficiales de Cifras y Letras al ritmo del programa.',
    accent: 'cyan',
    icon: Tv,
  },
  {
    id: 'ruleta_caos',
    label: 'Ruleta del Plató',
    tag: 'Modificadores',
    desc: 'Cada ronda gira la ruleta: puntos ×2, reloj turbo 20s, 7 vocales, objetivos hasta 2.999 o tilde Ultra Hard.',
    accent: 'violet',
    icon: Dices,
  },
  {
    id: 'bomba_tiempo',
    label: 'Cuenta Atrás Letal',
    tag: 'Reloj Único',
    desc: 'Empiezas con 35s totales para toda la partida. Cada acierto suma +6s o +10s antes de que explote el reloj.',
    accent: 'rose',
    icon: Bomb,
  },
  {
    id: 'cifras_extremas',
    label: 'Cifras Extremas',
    tag: 'Hasta 2.999',
    desc: 'Objetivos gigantes entre 500 y 2.999 con 3–4 números grandes y bonus extra si usas todas las fichas.',
    accent: 'amber',
    icon: Sparkles,
  },
  {
    id: 'duelo_cpu',
    label: 'Vs Máquina',
    tag: '1 vs CPU',
    desc: 'Compite ronda a ronda contra la IA en el nivel que elijas.',
    accent: 'cyan',
    icon: Bot,
  },
  {
    id: 'duelo_local',
    label: '2 Jugadores',
    tag: 'Local',
    desc: 'Duelo por turnos ocultos para dos personas en el mismo tablero.',
    accent: 'emerald',
    icon: Users,
  },
  {
    id: 'ronda_final',
    label: 'Ronda Final',
    tag: '×2 · 45s',
    desc: '4 pruebas decisivas en 45s con puntos dobles. Llega a 50 pts.',
    accent: 'amber',
    icon: Flame,
  },
  {
    id: 'la_llave',
    label: 'La Llave',
    tag: '1 Llave · API',
    desc: 'Descifra el enigma de la API (solo longitud y definición) para ganar 1 llave y saltar cualquier nivel con sus respuestas.',
    accent: 'amber',
    icon: KeyRound,
  },
  {
    id: 'duelo_final',
    label: 'Duelo Final',
    tag: '35s Maestro',
    desc: 'Desafío de 35s contra el nivel Maestro sin margen de error.',
    accent: 'rose',
    icon: Crown,
  },
  {
    id: 'supervivencia',
    label: 'Supervivencia',
    tag: '3 Vidas',
    desc: '3 vidas iniciales, multiplicador de racha y retos crecientes.',
    accent: 'rose',
    icon: Heart,
  },
  {
    id: 'blitz',
    label: 'Blitz 30s',
    tag: 'Contrarreloj',
    desc: 'Velocidad pura de 30s por prueba con bonus por racha.',
    accent: 'amber',
    icon: Zap,
  },
  {
    id: 'gran_experto',
    label: 'Modo Experto',
    tag: 'Hasta 1.999',
    desc: 'Objetivos hasta 1.999, mínimo 6 letras en palabras y sin pistas.',
    accent: 'violet',
    icon: ShieldAlert,
  },
  {
    id: 'maraton',
    label: 'Maratón 10',
    tag: '10 Rondas',
    desc: 'Serie larga de 10 rondas alternas para lograr tu mejor marca.',
    accent: 'emerald',
    icon: Layers,
  },
  {
    id: 'cifras',
    label: 'Sólo Cifras',
    tag: 'Cálculo',
    desc: 'Entrenamiento continuo exclusivo del tablero numérico.',
    accent: 'cyan',
    icon: Calculator,
  },
  {
    id: 'letras',
    label: 'Sólo Letras',
    tag: 'Vocabulario',
    desc: 'Rondas continuas de palabras verificadas por tribunal Gemini.',
    accent: 'violet',
    icon: Type,
  },
  {
    id: 'ultra_hard',
    label: 'Letras Ultra Hard',
    tag: 'Tildes · 1 Máx',
    desc: 'Arrastra la única tilde desde la esquina a una vocal si tu palabra la lleva. Ortografía estricta.',
    accent: 'rose',
    icon: Flame,
  },
];

export function getGameModeInfo(mode: GameMode): GameModeCatalogItem {
  return (
    GAME_MODES_CATALOG.find((item) => item.id === mode) ?? GAME_MODES_CATALOG[0]
  );
}
