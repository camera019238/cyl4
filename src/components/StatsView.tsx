import { useState } from 'react';
import {
  Award,
  BarChart3,
  Bookmark,
  CircleCheck,
  Download,
  Flame,
  Play,
  RotateCcw,
  Shield,
  Trash2,
  Trophy,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  DEFAULT_CHALLENGES,
  DEFAULT_STATS,
  exportHistoryCsv,
  getDailyStudioMissions,
  getPlayerRank,
  type PlayerStats,
  type SavedPuzzle,
  saveStats,
} from '../engine/storage';
import { soundEngine } from '../engine/sound';

interface StatsViewProps {
  stats: PlayerStats;
  onUpdateStats: (next: PlayerStats) => void;
  onReplayPuzzle?: (puzzle: SavedPuzzle) => void;
  onDeleteSavedPuzzle?: (puzzleId: string) => void;
  onClaimMission?: (missionId: string) => void;
}

export function StatsView({
  stats,
  onUpdateStats,
  onReplayPuzzle,
  onDeleteSavedPuzzle,
  onClaimMission,
}: StatsViewProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  const handleReset = () => {
    saveStats({ ...DEFAULT_STATS, challenges: { ...DEFAULT_CHALLENGES } });
    onUpdateStats({ ...DEFAULT_STATS, challenges: { ...DEFAULT_CHALLENGES } });
    setConfirmReset(false);
  };

  const rank = getPlayerRank(stats);
  const missCifrasCount = Math.max(
    0,
    stats.cifrasRounds - stats.exactCifrasCount - stats.approxCifrasCount,
  );
  const wordLengthEntries = [2, 3, 4, 5, 6, 7, 8, 9, 10].map((len) => ({
    len,
    count: stats.wordLengthCounts[len] ?? 0,
  }));
  const maxWordBucket = Math.max(
    1,
    ...wordLengthEntries.map((entry) => entry.count),
  );

  const dailyCompletedCount = Object.values(stats.dailyRecords).filter(
    (d) => d.cifrasCompleted && d.letrasCompleted,
  ).length;

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-6">
      <div className="bg-[#0F1B33] border border-cyan-500/35 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-mono uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
            <Shield className="w-4 h-4" />
            <span>Nivel {rank.level} · Trayectoria de Concursante</span>
          </div>
          <h2 className="text-2xl font-extrabold text-white">{rank.title}</h2>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            Supervivencia récord: {stats.survivalBestRounds} rondas · Bomba
            récord: {stats.bombaBestScore} pts · Duelos Finales ganados:{' '}
            {stats.dueloFinalWins}
          </div>
        </div>

        <div className="w-full md:w-80 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-amber-300 font-bold">{rank.currentXp} XP</span>
            <span className="text-slate-400">
              Siguiente nivel: {rank.nextLevelXp} XP ({rank.progressPct}%)
            </span>
          </div>
          <div className="h-3 w-full rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-cyan-500 to-amber-400 transition-all duration-300"
              style={{ width: `${rank.progressPct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-semibold text-slate-400">
            Puntos acumulados
          </div>
          <div className="text-3xl font-mono font-extrabold text-amber-400 tabular-nums mt-1">
            {stats.totalPoints.toLocaleString('es-ES')}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {stats.roundsPlayed} rondas · {stats.gamesPlayed} partidas
          </div>
        </div>

        <div className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-semibold text-slate-400">
            Exactas en Cifras
          </div>
          <div className="text-3xl font-mono font-extrabold text-cyan-300 tabular-nums mt-1">
            {stats.exactCifrasCount}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            de {stats.cifrasRounds} pruebas numéricas
          </div>
        </div>

        <div className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-semibold text-slate-400">
            Palabra récord
          </div>
          <div className="text-2xl font-mono font-extrabold text-emerald-300 truncate mt-1">
            {stats.longestWord || '—'}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {stats.longestWord
              ? `${stats.longestWord.length} letras · ${stats.validLetrasCount} válidas`
              : 'Sin palabras todavía'}
          </div>
        </div>

        <div className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            <span>Mejor racha</span>
          </div>
          <div className="text-3xl font-mono font-extrabold text-white tabular-nums mt-1">
            {stats.bestStreak}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            Actual: {stats.currentStreak} · Retos diarios: {dailyCompletedCount}
          </div>
        </div>
      </div>

      {(() => {
        const missions = getDailyStudioMissions(stats);
        return (
          <section className="bg-[#0F1B33] border border-amber-500/35 rounded-2xl p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-400" />
                <span>Misiones del Plató de Hoy</span>
              </h3>
              <span className="text-xs font-mono text-amber-300 tabular-nums">
                {missions.filter((m) => m.completed).length} / {missions.length} completadas
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {missions.map((m) => {
                const pct = Math.min(
                  100,
                  Math.round((m.progress / Math.max(1, m.target)) * 100),
                );
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 ${
                      m.claimed
                        ? 'bg-emerald-950/25 border-emerald-500/40'
                        : m.completed
                          ? 'bg-amber-950/30 border-amber-400/55'
                          : 'bg-slate-950/60 border-slate-800'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1 text-xs font-bold text-white">
                        <span>{m.title}</span>
                        <span className="font-mono text-amber-300">
                          +{m.rewardPoints}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug">
                        {m.description}
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-300 tabular-nums">
                        <span>
                          {m.progress} / {m.target}
                        </span>
                        <span>{pct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            m.completed ? 'bg-emerald-400' : 'bg-cyan-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      {m.completed && !m.claimed && onClaimMission ? (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.play('missionDone');
                            onClaimMission(m.id);
                          }}
                          className="w-full min-h-[34px] rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs cursor-pointer"
                        >
                          Reclamar +{m.rewardPoints} pts
                        </button>
                      ) : (
                        <div className="text-[11px] font-mono font-bold text-center text-emerald-300">
                          {m.claimed ? 'Recompensada ✓' : 'En progreso'}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })()}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-400" />
            <span>Balance contra la Máquina</span>
          </h3>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
              <div className="text-2xl font-mono font-extrabold text-emerald-400 tabular-nums">
                {stats.cpuWins}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">Victorias</div>
            </div>
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
              <div className="text-2xl font-mono font-extrabold text-slate-300 tabular-nums">
                {stats.cpuDraws}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">Empates</div>
            </div>
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
              <div className="text-2xl font-mono font-extrabold text-rose-400 tabular-nums">
                {stats.cpuLosses}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">Derrotas</div>
            </div>
          </div>

          {stats.topWords.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="text-xs font-semibold text-slate-400">
                Mejores palabras encontradas
              </div>
              <div className="flex flex-wrap gap-1.5">
                {stats.topWords.map((w) => (
                  <span
                    key={w}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 font-mono text-xs font-bold text-cyan-200"
                  >
                    {w} ({w.length})
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="lg:col-span-2 bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Award className="w-4 h-4 text-cyan-400" />
              <span>Logros del Concurso</span>
            </h3>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {stats.unlockedAchievements.length} / {ACHIEVEMENTS.length}{' '}
              desbloqueados
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ACHIEVEMENTS.map((ach) => {
              const unlocked = stats.unlockedAchievements.includes(ach.id);
              return (
                <div
                  key={ach.id}
                  className={`rounded-xl p-3.5 border flex items-start gap-3 ${
                    unlocked
                      ? 'bg-emerald-950/25 border-emerald-500/40 text-white'
                      : 'bg-slate-950/40 border-slate-800 text-slate-400 opacity-75'
                  }`}
                >
                  <CircleCheck
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      unlocked ? 'text-emerald-400' : 'text-slate-600'
                    }`}
                  />
                  <div>
                    <div className="text-sm font-bold">{ach.title}</div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {ach.description}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-cyan-400" />
            <span>Análisis de Cifras y Distribución Léxica</span>
          </h3>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-400">
              Precisión en pruebas de Cifras ({stats.cifrasRounds} jugadas)
            </div>
            <div className="grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-2.5">
                <div className="text-xl font-extrabold text-emerald-400">
                  {stats.exactCifrasCount}
                </div>
                <div className="text-[11px] font-sans text-slate-400">
                  Exactas
                </div>
              </div>
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-2.5">
                <div className="text-xl font-extrabold text-amber-300">
                  {stats.approxCifrasCount}
                </div>
                <div className="text-[11px] font-sans text-slate-400">
                  Aproximadas
                </div>
              </div>
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-2.5">
                <div className="text-xl font-extrabold text-slate-400">
                  {missCifrasCount}
                </div>
                <div className="text-[11px] font-sans text-slate-400">
                  Sin puntuar
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-800">
            <div className="text-xs font-semibold text-slate-400">
              Palabras válidas por longitud (2–10 letras)
            </div>
            <div className="space-y-1.5">
              {wordLengthEntries.map((entry) => {
                const pct = Math.round((entry.count / maxWordBucket) * 100);
                return (
                  <div
                    key={entry.len}
                    className="flex items-center gap-3 text-xs font-mono tabular-nums"
                  >
                    <span className="w-12 text-slate-400">
                      {entry.len} let.
                    </span>
                    <div className="flex-1 h-2.5 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-cyan-400 rounded-full"
                        style={{ width: `${entry.count > 0 ? Math.max(6, pct) : 0}%` }}
                      />
                    </div>
                    <span className="w-8 text-right text-slate-200 font-bold">
                      {entry.count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono tabular-nums">
            <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-2.5">
              <div className="text-lg font-extrabold text-cyan-300">
                {stats.challenges.anagramSolved}
              </div>
              <div className="text-[11px] font-sans text-slate-400">
                Ocultas
              </div>
            </div>
            <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-2.5">
              <div className="text-lg font-extrabold text-amber-300">
                {stats.challenges.mentalBestScore}
              </div>
              <div className="text-[11px] font-sans text-slate-400">
                Cálculo 60s
              </div>
            </div>
            <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-2.5">
              <div className="text-lg font-extrabold text-emerald-300">
                {stats.challenges.ladderBestChain}
              </div>
              <div className="text-[11px] font-sans text-slate-400">
                Escalera
              </div>
            </div>
            <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-2.5">
              <div className="text-lg font-extrabold text-white">
                {stats.challenges.familyBestCount}
              </div>
              <div className="text-[11px] font-sans text-slate-400">
                Familia máx.
              </div>
            </div>
            <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-2.5">
              <div className="text-lg font-extrabold text-amber-300">
                {stats.challenges.feverBestCount}
              </div>
              <div className="text-[11px] font-sans text-slate-400">
                Fiebre Atril
              </div>
            </div>
            <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-2.5">
              <div className="text-lg font-extrabold text-emerald-300">
                {stats.challenges.enigmaSolvedCount}
              </div>
              <div className="text-[11px] font-sans text-slate-400">
                Wordle 5
              </div>
            </div>
            <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-2.5">
              <div className="text-lg font-extrabold text-cyan-300">
                {stats.challenges.chainBestLength}
              </div>
              <div className="text-[11px] font-sans text-slate-400">
                Encadenadas
              </div>
            </div>
            <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-2.5">
              <div className="text-lg font-extrabold text-rose-300">
                {stats.challenges.equationBestStreak}
              </div>
              <div className="text-[11px] font-sans text-slate-400">
                Ecuación
              </div>
            </div>
          </div>
        </section>

        <section className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Bookmark className="w-4 h-4 text-amber-400" />
              <span>Cuaderno de Pruebas Guardadas</span>
            </h3>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {stats.savedPuzzles.length} / 30
            </span>
          </div>

          {stats.savedPuzzles.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">
              Tras cualquier ronda en el Plató puedes pulsar «Guardar en
              Cuaderno» para archivarla y rejugarla cuando quieras.
            </p>
          ) : (
            <div className="divide-y divide-slate-800 max-h-96 overflow-y-auto pr-1">
              {stats.savedPuzzles.map((pz) => (
                <div
                  key={pz.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span
                        className={`font-mono font-bold ${
                          pz.phase === 'cifras'
                            ? 'text-amber-300'
                            : 'text-cyan-300'
                        }`}
                      >
                        {pz.phase === 'cifras' ? 'CIFRAS' : 'LETRAS'}
                      </span>
                      <span className="text-slate-500">·</span>
                      <span className="font-mono text-slate-400">
                        Óptimo: {pz.bestPossible}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-white truncate mt-0.5">
                      {pz.label}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {pz.shareCode}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onReplayPuzzle && (
                      <button
                        type="button"
                        onClick={() => onReplayPuzzle(pz)}
                        className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Rejugar</span>
                      </button>
                    )}
                    {onDeleteSavedPuzzle && (
                      <button
                        type="button"
                        onClick={() => onDeleteSavedPuzzle(pz.id)}
                        aria-label="Eliminar prueba guardada"
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-slate-800 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-white">
            Historial reciente de rondas
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {stats.history.length > 0 && (
              <button
                type="button"
                onClick={() => exportHistoryCsv(stats)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-cyan-300 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exportar CSV</span>
              </button>
            )}
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-rose-300 hover:bg-rose-950/40 border border-slate-700 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reiniciar estadísticas</span>
              </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-rose-300 font-medium">
                ¿Borrar todo el historial?
              </span>
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[40px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[40px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          )}
          </div>
        </div>

        {stats.history.length === 0 ? (
          <p className="text-sm text-slate-400 py-4 text-center">
            Juega rondas en el Plató para registrar tu historial y marcas
            personales.
          </p>
        ) : (
          <div className="divide-y divide-slate-800">
            {stats.history.slice(0, 15).map((h) => (
              <div
                key={h.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`font-mono font-bold text-xs px-2 py-1 rounded-md ${
                      h.phase === 'cifras'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-cyan-500/15 text-cyan-300'
                    }`}
                  >
                    {h.phase === 'cifras' ? 'CIFRAS' : 'LETRAS'}
                  </span>
                  <div className="truncate">
                    <span className="font-mono font-bold text-white">
                      {h.userAnswer}
                    </span>
                    <span className="text-slate-400 text-xs ml-2">
                      · {h.targetOrRack}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                  <span className="text-slate-400">
                    Óptimo:{' '}
                    <strong className="text-slate-200">{h.bestPossible}</strong>
                  </span>
                  <span
                    className={`font-bold ${
                      h.userPoints > 0 ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    +{h.userPoints} pts
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
