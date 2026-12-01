import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Copy,
  Play,
  RotateCcw,
  Trophy,
  Undo2,
} from 'lucide-react';
import {
  type CifrasOperator,
  createSeededRng,
  evaluateCifrasOperation,
  formatOpSymbol,
  generateCifrasRound,
  scoreCifrasDifference,
  solveCifras,
} from '../engine/cifras';
import {
  dictionaryEngine,
  type DictionaryStats,
  type RackWordMatch,
} from '../engine/dictionary';
import { solveRackViaApi, verifyWordViaApi } from '../engine/letrasApi';
import { soundEngine } from '../engine/sound';
import {
  type DailyRecord,
  getTodayDateKey,
  type PlayerStats,
} from '../engine/storage';

interface DailyChallengeViewProps {
  dictStats: DictionaryStats;
  stats: PlayerStats;
  onSaveDaily: (record: DailyRecord) => void;
}

interface DailyCifrasTile {
  id: string;
  val: number;
  isOriginal: boolean;
  used: boolean;
}

interface DailyCifrasStep {
  id: string;
  a: number;
  op: CifrasOperator;
  b: number;
  result: number;
  tileAId: string;
  tileBId: string;
  resultTileId: string;
  text: string;
}

export function DailyChallengeView({
  dictStats: _dictStats,
  stats,
  onSaveDaily,
}: DailyChallengeViewProps) {
  const dateKey = getTodayDateKey();
  const existingRecord: DailyRecord = stats.dailyRecords[dateKey] ?? {
    dateKey,
    cifrasCompleted: false,
    cifrasPoints: 0,
    cifrasValue: null,
    cifrasTarget: 0,
    letrasCompleted: false,
    letrasPoints: 0,
    letrasWord: '',
    totalPoints: 0,
  };

  const dailyCifras = useMemo(() => {
    return generateCifrasRound(
      { largeCount: 2, expertRange: false },
      createSeededRng(`cifras_${dateKey}`),
    );
  }, [dateKey]);

  const dailyLetrasRack = useMemo(() => {
    const rng = createSeededRng(`letras_${dateKey}`);
    return dictionaryEngine.generateLetrasRack(4, rng);
  }, [dateKey]);

  const [cifrasTiles, setCifrasTiles] = useState<DailyCifrasTile[]>(() =>
    dailyCifras.numbers.map((n, i) => ({
      id: `d_${i}`,
      val: n,
      isOriginal: true,
      used: false,
    })),
  );
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [selectedOp, setSelectedOp] = useState<CifrasOperator | null>(null);
  const [cifrasSteps, setCifrasSteps] = useState<DailyCifrasStep[]>([]);
  const [cifrasError, setCifrasError] = useState<string | null>(null);
  const [usedLetterIdx, setUsedLetterIdx] = useState<number[]>([]);
  const [copied, setCopied] = useState(false);
  const [edgeDateKey, setEdgeDateKey] = useState<string | null>(null);
  const [verifyingLetras, setVerifyingLetras] = useState(false);
  const [letrasApiError, setLetrasApiError] = useState<string | null>(null);
  const [optimalLetras, setOptimalLetras] = useState<RackWordMatch[]>([]);

  useEffect(() => {
    let active = true;
    fetch('/api/daily-challenge')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; dateKey?: string } | null) => {
        if (active && data?.ok && data.dateKey) {
          setEdgeDateKey(data.dateKey);
        }
      })
      .catch(() => {
        // Offline or static hosting
      });
    return () => {
      active = false;
    };
  }, []);

  const completedDaysCount = useMemo(
    () =>
      Object.values(stats.dailyRecords).filter(
        (d) => d.cifrasCompleted && d.letrasCompleted,
      ).length,
    [stats.dailyRecords],
  );

  const dailyWord = usedLetterIdx.map((i) => dailyLetrasRack[i] ?? '').join('');

  const handleTileClick = (tileId: string) => {
    if (existingRecord.cifrasCompleted) return;
    const tile = cifrasTiles.find((t) => t.id === tileId && !t.used);
    if (!tile) return;
    setCifrasError(null);

    if (selectedTileId === null) {
      soundEngine.play('tick');
      setSelectedTileId(tileId);
      return;
    }
    if (selectedTileId === tileId) {
      setSelectedTileId(null);
      setSelectedOp(null);
      return;
    }
    if (!selectedOp) {
      soundEngine.play('tick');
      setSelectedTileId(tileId);
      return;
    }

    const t1 = cifrasTiles.find((t) => t.id === selectedTileId);
    if (!t1) return;
    const res = evaluateCifrasOperation(t1.val, selectedOp, tile.val);
    if (!res.ok) {
      soundEngine.play('error');
      setCifrasError(res.reason);
      setSelectedOp(null);
      return;
    }

    soundEngine.play('tile');
    const resultId = `dres_${Date.now()}_${cifrasSteps.length}`;
    setCifrasTiles((prev) => [
      ...prev.map((t) =>
        t.id === t1.id || t.id === tile.id ? { ...t, used: true } : t,
      ),
      { id: resultId, val: res.result, isOriginal: false, used: false },
    ]);
    setCifrasSteps((prev) => [
      ...prev,
      {
        id: resultId,
        a: t1.val,
        op: selectedOp,
        b: tile.val,
        result: res.result,
        tileAId: t1.id,
        tileBId: tile.id,
        resultTileId: resultId,
        text: `${t1.val} ${formatOpSymbol(selectedOp)} ${tile.val} = ${res.result}`,
      },
    ]);
    setSelectedTileId(null);
    setSelectedOp(null);
  };

  const handleUndoCifras = () => {
    if (cifrasSteps.length === 0 || existingRecord.cifrasCompleted) return;
    soundEngine.play('undo');
    const last = cifrasSteps[cifrasSteps.length - 1];
    setCifrasSteps((prev) => prev.slice(0, -1));
    setCifrasTiles((prev) =>
      prev
        .filter((t) => t.id !== last.resultTileId)
        .map((t) =>
          t.id === last.tileAId || t.id === last.tileBId
            ? { ...t, used: false }
            : t,
        ),
    );
    setSelectedTileId(null);
    setSelectedOp(null);
    setCifrasError(null);
  };

  const handleSubmitDailyCifras = () => {
    if (existingRecord.cifrasCompleted) return;
    const avail = cifrasTiles.filter((t) => !t.used);
    let bestVal = avail[0]?.val ?? 0;
    let minDiff = Math.abs(bestVal - dailyCifras.target);
    for (const t of avail) {
      const d = Math.abs(t.val - dailyCifras.target);
      if (d < minDiff) {
        minDiff = d;
        bestVal = t.val;
      }
    }
    const { points } = scoreCifrasDifference(minDiff);
    if (existingRecord.letrasCompleted) {
      soundEngine.play(
        points + existingRecord.letrasPoints > 0 ? 'victory' : 'defeat',
      );
    } else {
      soundEngine.play(minDiff === 0 ? 'exact' : points > 0 ? 'win' : 'defeat');
    }
    onSaveDaily({
      ...existingRecord,
      cifrasCompleted: true,
      cifrasPoints: points,
      cifrasValue: bestVal,
      cifrasTarget: dailyCifras.target,
      totalPoints: points + existingRecord.letrasPoints,
    });
  };

  const handleSubmitDailyLetras = async () => {
    if (existingRecord.letrasCompleted || verifyingLetras) return;
    setLetrasApiError(null);

    if (dailyWord.length === 0) {
      soundEngine.play('tick');
      onSaveDaily({
        ...existingRecord,
        letrasCompleted: true,
        letrasPoints: 0,
        letrasWord: '-',
        totalPoints: existingRecord.cifrasPoints,
      });
      void solveRackViaApi(dailyLetrasRack).then((res) => {
        if (res.ok) setOptimalLetras(res.bestWords);
      });
      return;
    }

    setVerifyingLetras(true);
    const val = await verifyWordViaApi(dailyWord, dailyLetrasRack, {
      includeSuggestions: true,
    });
    setVerifyingLetras(false);

    if (!val.ok) {
      soundEngine.play('error');
      setLetrasApiError(val.error);
      return;
    }

    if (val.bestWords) {
      setOptimalLetras(val.bestWords);
    }
    const points = val.valid ? dailyWord.length : 0;
    soundEngine.play(
      val.valid ? (points >= 7 ? 'exact' : 'wordHit') : 'defeat',
    );
    onSaveDaily({
      ...existingRecord,
      letrasCompleted: true,
      letrasPoints: points,
      letrasWord: dailyWord,
      totalPoints: existingRecord.cifrasPoints + points,
    });
  };

  const optimalCifras = useMemo(() => {
    if (!existingRecord.cifrasCompleted) return null;
    return solveCifras(dailyCifras.numbers, dailyCifras.target);
  }, [existingRecord.cifrasCompleted, dailyCifras]);

  useEffect(() => {
    if (
      existingRecord.letrasCompleted &&
      optimalLetras.length === 0 &&
      dailyLetrasRack.length > 0
    ) {
      void solveRackViaApi(dailyLetrasRack).then((res) => {
        if (res.ok) setOptimalLetras(res.bestWords);
      });
    }
  }, [existingRecord.letrasCompleted, optimalLetras.length, dailyLetrasRack]);

  const handleShareDaily = async () => {
    const text = `Cifras y Letras TV · Reto ${dateKey}\nCifras (${dailyCifras.target}): ${existingRecord.cifrasValue ?? '-'} (+${existingRecord.cifrasPoints} pts)\nLetras: ${existingRecord.letrasWord || '-'} (+${existingRecord.letrasPoints} pts)\nTotal: ${existingRecord.totalPoints} / 20 pts`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-6">
      <div className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Calendar className="w-5 h-5 text-amber-400" />
            <span>Reto Diario · {dateKey}</span>
          </h2>
          <p className="text-sm text-slate-400">
            Dos pruebas fijas cada día idénticas para todos los jugadores ·{' '}
            <span className="font-mono text-slate-300 tabular-nums">
              {completedDaysCount} retos completados
            </span>
            {edgeDateKey ? (
              <span className="font-mono text-cyan-300">
                {' '}
                · Edge UTC ({edgeDateKey})
              </span>
            ) : null}
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-xs text-slate-400">Marcador de hoy</div>
            <div className="text-2xl font-mono font-extrabold text-amber-400 tabular-nums">
              {existingRecord.totalPoints} / 20
            </div>
          </div>

          {existingRecord.cifrasCompleted &&
            existingRecord.letrasCompleted && (
              <button
                type="button"
                onClick={() => void handleShareDaily()}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm whitespace-nowrap cursor-pointer"
              >
                {copied ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>{copied ? 'Copiado' : 'Compartir reto'}</span>
              </button>
            )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-mono uppercase tracking-wider text-amber-300 font-bold">
                Prueba 1 · Cifras del día
              </span>
              <div className="text-4xl font-mono font-extrabold text-white tabular-nums mt-1">
                Objetivo:{' '}
                <span className="text-amber-400">{dailyCifras.target}</span>
              </div>
            </div>
            {existingRecord.cifrasCompleted && (
              <div className="flex items-center gap-1.5 text-emerald-400 font-mono font-bold text-sm">
                <Trophy className="w-4 h-4" />
                <span>+{existingRecord.cifrasPoints} pts</span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {cifrasTiles.map((tile) => {
              if (tile.used) return null;
              return (
                <button
                  key={tile.id}
                  type="button"
                  disabled={existingRecord.cifrasCompleted}
                  onClick={() => handleTileClick(tile.id)}
                  className={`min-w-[52px] h-13 px-3 rounded-xl font-mono font-extrabold text-lg text-white tabular-nums cursor-pointer disabled:opacity-60 ${
                    selectedTileId === tile.id
                      ? 'game-tile-selected'
                      : !tile.isOriginal
                        ? 'game-tile-result'
                        : 'game-tile'
                  }`}
                >
                  {tile.val}
                </button>
              );
            })}
          </div>

          {!existingRecord.cifrasCompleted ? (
            <>
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-bold text-cyan-300 text-lg">
                  {selectedTileId
                    ? `${cifrasTiles.find((t) => t.id === selectedTileId)?.val ?? ''} ${selectedOp ? formatOpSymbol(selectedOp) : ''}`
                    : 'Elige fichas y operador'}
                </span>
                <div className="flex gap-1.5">
                  {(['+', '-', '*', '/'] as const).map((op) => (
                    <button
                      key={op}
                      type="button"
                      disabled={selectedTileId === null}
                      onClick={() => setSelectedOp(op)}
                      className={`w-10 h-10 rounded-lg font-mono font-bold text-lg border cursor-pointer disabled:opacity-40 ${
                        selectedOp === op
                          ? 'bg-amber-500 text-slate-950 border-amber-300'
                          : 'bg-slate-800 text-cyan-300 border-slate-700'
                      }`}
                    >
                      {formatOpSymbol(op)}
                    </button>
                  ))}
                </div>
              </div>

              {cifrasError && (
                <p className="text-xs text-rose-400 font-medium">
                  {cifrasError}
                </p>
              )}

              {cifrasSteps.length > 0 && (
                <div className="space-y-1 font-mono text-xs text-slate-300 tabular-nums">
                  {cifrasSteps.map((s) => (
                    <div key={s.id}>{s.text}</div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleUndoCifras}
                  disabled={cifrasSteps.length === 0}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-slate-800 text-xs font-semibold text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Deshacer</span>
                </button>
                <button
                  type="button"
                  onClick={handleSubmitDailyCifras}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>Entregar Cifras</span>
                </button>
              </div>
            </>
          ) : (
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2 text-sm">
              <div className="text-slate-200">
                Tu entrega:{' '}
                <strong className="font-mono text-amber-400">
                  {existingRecord.cifrasValue}
                </strong>
              </div>
              {optimalCifras && (
                <div className="text-xs text-slate-300 space-y-1">
                  <div className="text-cyan-300 font-semibold">
                    Óptimo: {optimalCifras.bestValue}
                  </div>
                  {optimalCifras.steps.map((s, idx) => (
                    <div key={idx} className="font-mono">
                      {idx + 1}. {s.text}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-mono uppercase tracking-wider text-cyan-300 font-bold">
                Prueba 2 · Letras del día
              </span>
              <div className="text-lg font-bold text-white mt-1">
                Atril diario de 10 fichas
              </div>
            </div>
            {existingRecord.letrasCompleted && (
              <div className="flex items-center gap-1.5 text-emerald-400 font-mono font-bold text-sm">
                <Trophy className="w-4 h-4" />
                <span>+{existingRecord.letrasPoints} pts</span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {dailyLetrasRack.map((ch, idx) => {
              const isUsed = usedLetterIdx.includes(idx);
              return (
                <button
                  key={`${idx}_${ch}`}
                  type="button"
                  disabled={existingRecord.letrasCompleted || isUsed}
                  onClick={() => {
                    soundEngine.play('tile');
                    setUsedLetterIdx((prev) => [...prev, idx]);
                  }}
                  className={`w-11 h-12 rounded-xl font-mono font-extrabold text-xl text-white flex items-center justify-center cursor-pointer ${
                    isUsed
                      ? 'bg-slate-900 border border-slate-800 text-slate-600 opacity-35'
                      : 'game-tile'
                  }`}
                >
                  {ch}
                </button>
              );
            })}
          </div>

          {!existingRecord.letrasCompleted ? (
            <>
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 min-h-[56px] flex items-center justify-center font-mono font-extrabold text-2xl tracking-widest text-amber-300">
                {dailyWord || (
                  <span className="text-sm font-sans font-normal tracking-normal text-slate-500">
                    Forma tu mejor palabra
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('undo');
                      setUsedLetterIdx((prev) => prev.slice(0, -1));
                    }}
                    disabled={usedLetterIdx.length === 0}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-slate-800 text-xs font-semibold text-cyan-300 disabled:opacity-40 cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span>Quitar última</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('undo');
                      setUsedLetterIdx([]);
                    }}
                    disabled={usedLetterIdx.length === 0}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-slate-800 text-xs font-semibold text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Borrar</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSubmitDailyLetras()}
                  disabled={verifyingLetras}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-bold text-sm cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {verifyingLetras ? 'Verificando…' : 'Entregar Palabra'}
                  </span>
                </button>
              </div>
              {letrasApiError && (
                <p className="text-xs text-rose-400 font-medium">
                  {letrasApiError}
                </p>
              )}
            </>
          ) : (
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2 text-sm">
              <div className="text-slate-200">
                Tu palabra:{' '}
                <strong className="font-mono text-amber-400">
                  {existingRecord.letrasWord}
                </strong>
              </div>
              {optimalLetras.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-cyan-300">
                    Mejores palabras posibles:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {optimalLetras.slice(0, 10).map((m) => (
                      <span
                        key={m.word}
                        className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-xs text-slate-200"
                      >
                        {m.word} ({m.length})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
