import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Brain,
  Check,
  Flame,
  Lightbulb,
  Play,
  RotateCcw,
  Shuffle,
  Sparkles,
  Timer,
  Undo2,
} from 'lucide-react';
import {
  type CifrasOperator,
  evaluateCifrasOperation,
  formatOpSymbol,
} from '../engine/cifras';
import {
  dictionaryEngine,
  type DictionaryStats,
  normalizeWord,
  type RackWordMatch,
} from '../engine/dictionary';
import { verifyWordViaApi } from '../engine/letrasApi';
import { soundEngine } from '../engine/sound';
import type { ChallengeStats, PlayerStats } from '../engine/storage';

type ChallengeId =
  | 'anagrama'
  | 'mental'
  | 'escalera'
  | 'familia'
  | 'fiebre'
  | 'enigma5'
  | 'encadenadas'
  | 'ecuacion';

interface ChallengesHubProps {
  dictStats: DictionaryStats;
  stats: PlayerStats;
  onUpdateChallengeStats: (
    updater: (curr: ChallengeStats) => Partial<ChallengeStats>,
    bonusPoints?: number,
  ) => void;
}

const CHALLENGE_TABS: { id: ChallengeId; label: string }[] = [
  { id: 'anagrama', label: 'Palabra Oculta' },
  { id: 'mental', label: 'Cálculo Express' },
  { id: 'escalera', label: 'Escalera Léxica' },
  { id: 'familia', label: 'Familia de Palabras' },
  { id: 'fiebre', label: 'Fiebre de Atril' },
  { id: 'enigma5', label: 'Wordle Plató 5' },
  { id: 'encadenadas', label: 'Encadenadas' },
  { id: 'ecuacion', label: 'Ecuación Oculta' },
];

function scrambleWord(word: string): string[] {
  const arr = word.split('');
  for (let attempt = 0; attempt < 6; attempt++) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    if (arr.join('') !== word) break;
  }
  return arr;
}

function generateMentalPuzzle(): { target: number; numbers: number[] } {
  const pool = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 25, 50];
  for (let attempt = 0; attempt < 25; attempt++) {
    const nums: number[] = [];
    for (let i = 0; i < 4; i++) {
      nums.push(pool[Math.floor(Math.random() * pool.length)]);
    }
    const a = nums[0];
    const b = nums[1];
    const c = nums[2];
    const ops: CifrasOperator[] = ['+', '-', '*', '/'];
    const op1 = ops[Math.floor(Math.random() * ops.length)];
    const r1 = evaluateCifrasOperation(a, op1, b);
    if (!r1.ok) continue;
    const op2 = ops[Math.floor(Math.random() * ops.length)];
    const r2 = evaluateCifrasOperation(r1.result, op2, c);
    if (!r2.ok) continue;
    if (r2.result >= 15 && r2.result <= 260) {
      return { target: r2.result, numbers: nums };
    }
  }
  return { target: 75, numbers: [25, 5, 10, 2] };
}

export function ChallengesHub({
  dictStats,
  stats,
  onUpdateChallengeStats,
}: ChallengesHubProps) {
  const [activeChallenge, setActiveChallenge] =
    useState<ChallengeId>('anagrama');

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-6">
      <div className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Brain className="w-5 h-5 text-cyan-400" />
            <span>Desafíos Especiales de Entrenamiento</span>
          </h2>
          <p className="text-sm text-slate-400">
            Ocho pruebas contrarreloj y de agilidad mental conectadas al motor de
            cálculo, al diccionario y a la API de Gemini.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 bg-slate-950/80 p-1 rounded-xl border border-slate-800">
          {CHALLENGE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                soundEngine.play('tick');
                setActiveChallenge(tab.id);
              }}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeChallenge === tab.id
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {activeChallenge === 'anagrama' && (
        <HiddenWordChallenge
          dictStats={dictStats}
          stats={stats.challenges}
          onUpdateChallengeStats={onUpdateChallengeStats}
        />
      )}

      {activeChallenge === 'mental' && (
        <MentalExpressChallenge
          stats={stats.challenges}
          onUpdateChallengeStats={onUpdateChallengeStats}
        />
      )}

      {activeChallenge === 'escalera' && (
        <WordLadderChallenge
          dictStats={dictStats}
          stats={stats.challenges}
          onUpdateChallengeStats={onUpdateChallengeStats}
        />
      )}

      {activeChallenge === 'familia' && (
        <WordFamilyChallenge
          dictStats={dictStats}
          stats={stats.challenges}
          onUpdateChallengeStats={onUpdateChallengeStats}
        />
      )}

      {activeChallenge === 'fiebre' && (
        <RackFeverChallenge
          stats={stats.challenges}
          onUpdateChallengeStats={onUpdateChallengeStats}
        />
      )}

      {activeChallenge === 'enigma5' && (
        <Enigma5Challenge
          stats={stats.challenges}
          onUpdateChallengeStats={onUpdateChallengeStats}
        />
      )}

      {activeChallenge === 'encadenadas' && (
        <ChainedWordsChallenge
          stats={stats.challenges}
          onUpdateChallengeStats={onUpdateChallengeStats}
        />
      )}

      {activeChallenge === 'ecuacion' && (
        <HiddenEquationChallenge
          stats={stats.challenges}
          onUpdateChallengeStats={onUpdateChallengeStats}
        />
      )}
    </div>
  );
}

function HiddenWordChallenge({
  dictStats: _dictStats,
  stats,
  onUpdateChallengeStats,
}: {
  dictStats: DictionaryStats;
  stats: ChallengeStats;
  onUpdateChallengeStats: ChallengesHubProps['onUpdateChallengeStats'];
}) {
  const [targetWord, setTargetWord] = useState<string | null>(null);
  const [tiles, setTiles] = useState<{ id: string; ch: string; used: boolean }[]>(
    [],
  );
  const [draftIds, setDraftIds] = useState<string[]>([]);
  const [hintTier, setHintTier] = useState(0);
  const [streak, setStreak] = useState(0);
  const [statusMsg, setStatusMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [revealed, setRevealed] = useState(false);

  const [checkingWord, setCheckingWord] = useState(false);

  const startNewWord = useCallback(() => {
    const picked = dictionaryEngine.pickRandomBaseWord(9, 10) ?? 'CONCURSO';
    const scrambled = scrambleWord(picked);
    soundEngine.play('tile');
    setTargetWord(picked);
    setTiles(scrambled.map((ch, idx) => ({ id: `hw_${idx}`, ch, used: false })));
    setDraftIds([]);
    setHintTier(0);
    setStatusMsg(null);
    setRevealed(false);
    setCheckingWord(false);
  }, []);

  useEffect(() => {
    if (!targetWord) {
      startNewWord();
    }
  }, [targetWord, startNewWord]);

  const draftWord = useMemo(() => {
    const map = new Map(tiles.map((t) => [t.id, t.ch]));
    return draftIds.map((id) => map.get(id) ?? '').join('');
  }, [tiles, draftIds]);

  const handlePickTile = (id: string) => {
    if (revealed || checkingWord) return;
    const tile = tiles.find((t) => t.id === id && !t.used);
    if (!tile) return;
    soundEngine.play('tile');
    setTiles((prev) =>
      prev.map((t) => (t.id === id ? { ...t, used: true } : t)),
    );
    setDraftIds((prev) => [...prev, id]);
    setStatusMsg(null);
  };

  const handleUndo = () => {
    if (revealed || checkingWord || draftIds.length === 0) return;
    soundEngine.play('undo');
    const last = draftIds[draftIds.length - 1];
    setDraftIds((prev) => prev.slice(0, -1));
    setTiles((prev) =>
      prev.map((t) => (t.id === last ? { ...t, used: false } : t)),
    );
  };

  const handleCheck = async () => {
    if (!targetWord || revealed || checkingWord) return;
    if (draftWord.length !== targetWord.length) {
      soundEngine.play('error');
      setStatusMsg({
        ok: false,
        text: `Debes usar las ${targetWord.length} fichas para resolver la palabra oculta.`,
      });
      return;
    }

    let isValid = draftWord === targetWord;
    if (!isValid) {
      setCheckingWord(true);
      const res = await verifyWordViaApi(
        draftWord,
        tiles.map((t) => t.ch),
      );
      setCheckingWord(false);
      if (!res.ok) {
        soundEngine.play('error');
        setStatusMsg({ ok: false, text: res.error });
        return;
      }
      isValid = res.valid;
    }

    if (isValid) {
      const nextStreak = streak + 1;
      const pts = Math.max(4, targetWord.length - hintTier * 2);
      setStreak(nextStreak);
      setRevealed(true);
      soundEngine.play(nextStreak >= 3 ? 'victory' : 'wordHit');
      setStatusMsg({
        ok: true,
        text: `¡Resuelta! "${draftWord}" es válida (+${pts} pts).`,
      });
      onUpdateChallengeStats(
        (curr) => ({
          anagramSolved: curr.anagramSolved + 1,
          anagramBestStreak: Math.max(curr.anagramBestStreak, nextStreak),
        }),
        pts,
      );
    } else {
      soundEngine.play('error');
      setStatusMsg({
        ok: false,
        text: `"${draftWord}" no es válida según el tribunal Gemini. Reordena e inténtalo de nuevo.`,
      });
    }
  };

  const handleRevealSolution = () => {
    if (!targetWord || revealed) return;
    soundEngine.play('defeat');
    setStreak(0);
    setRevealed(true);
    setStatusMsg({
      ok: false,
      text: `La palabra oculta era "${targetWord}".`,
    });
  };

  const hintDisplay = useMemo(() => {
    if (!targetWord || hintTier === 0) return null;
    const chars = targetWord.split('').map((ch, idx) => {
      if (hintTier >= 1 && idx === 0) return ch;
      if (hintTier >= 2 && ['A', 'E', 'I', 'O', 'U'].includes(ch)) return ch;
      if (hintTier >= 3 && idx === targetWord.length - 1) return ch;
      return '·';
    });
    return chars.join(' ');
  }, [targetWord, hintTier]);

  return (
    <div className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-lg font-bold text-white">
            Palabra Oculta de {targetWord?.length ?? 9} Letras
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Descifra la palabra original usando todas las fichas del atril.
          </p>
        </div>
        <div className="flex items-center gap-6 font-mono tabular-nums">
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Racha actual
            </div>
            <div className="text-xl font-extrabold text-emerald-400 flex items-center justify-end gap-1">
              <Flame className="w-4 h-4 text-amber-400" />
              <span>{streak}</span>
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Resueltas
            </div>
            <div className="text-xl font-extrabold text-cyan-300">
              {stats.anagramSolved}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap justify-center gap-2 sm:gap-2.5">
        {tiles.map((tile) => (
          <button
            key={tile.id}
            type="button"
            disabled={tile.used || revealed}
            onClick={() => handlePickTile(tile.id)}
            className={`w-11 h-12 sm:w-13 sm:h-14 rounded-xl font-mono font-extrabold text-xl flex items-center justify-center transition-all cursor-pointer ${
              tile.used
                ? 'bg-slate-900 border border-slate-800 text-slate-600 opacity-30'
                : 'game-tile text-white'
            }`}
          >
            {tile.ch}
          </button>
        ))}
      </div>

      <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-4 min-h-[68px] flex flex-col items-center justify-center gap-1.5">
        <div className="font-mono font-extrabold text-2xl sm:text-3xl tracking-widest text-amber-300">
          {draftWord || (
            <span className="text-sm font-sans font-normal tracking-normal text-slate-500">
              Pulsa las fichas en orden para formar la palabra completa
            </span>
          )}
        </div>
        {hintDisplay && (
          <div className="font-mono text-sm tracking-widest text-cyan-300">
            Esquema: {hintDisplay}
          </div>
        )}
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium border ${
            statusMsg.ok
              ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/35 border-rose-500/40 text-rose-200'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={revealed || draftIds.length === 0}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
            <span>Quitar letra</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!revealed) {
                soundEngine.play('tick');
                setTiles((prev) => {
                  const copy = [...prev];
                  for (let i = copy.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [copy[i], copy[j]] = [copy[j], copy[i]];
                  }
                  return copy;
                });
              }
            }}
            disabled={revealed}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold text-cyan-300 cursor-pointer"
          >
            <Shuffle className="w-4 h-4" />
            <span>Mezclar</span>
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.play('wildcard');
              setHintTier((h) => Math.min(3, h + 1));
            }}
            disabled={revealed || hintTier >= 3}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold text-amber-300 cursor-pointer"
          >
            <Lightbulb className="w-4 h-4" />
            <span>Pista ({hintTier}/3)</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {!revealed ? (
            <>
              <button
                type="button"
                onClick={handleRevealSolution}
                className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-rose-300 cursor-pointer"
              >
                Rendirse
              </button>
              <button
                type="button"
                onClick={() => void handleCheck()}
                disabled={checkingWord}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-bold text-sm cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{checkingWord ? 'Verificando…' : 'Comprobar'}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={startNewWord}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>Siguiente palabra</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function MentalExpressChallenge({
  stats,
  onUpdateChallengeStats,
}: {
  stats: ChallengeStats;
  onUpdateChallengeStats: ChallengesHubProps['onUpdateChallengeStats'];
}) {
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [timeLeft, setTimeLeft] = useState(60);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [target, setTarget] = useState(75);
  const [tiles, setTiles] = useState<
    { id: string; val: number; used: boolean }[]
  >([]);
  const [selId, setSelId] = useState<string | null>(null);
  const [selOp, setSelOp] = useState<CifrasOperator | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [initialNums, setInitialNums] = useState<number[]>([]);

  const loadNextPuzzle = useCallback(() => {
    const p = generateMentalPuzzle();
    setTarget(p.target);
    setInitialNums(p.numbers);
    setTiles(p.numbers.map((v, idx) => ({ id: `m_${idx}_${Date.now()}`, val: v, used: false })));
    setSelId(null);
    setSelOp(null);
    setErr(null);
  }, []);

  const startSession = () => {
    soundEngine.play('gong');
    setScore(0);
    setCombo(0);
    setTimeLeft(60);
    setFinished(false);
    setRunning(true);
    loadNextPuzzle();
  };

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setRunning(false);
          setFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (!finished) return;
    if (score >= 30) {
      soundEngine.play('victory');
    } else if (score === 0) {
      soundEngine.play('defeat');
    } else {
      soundEngine.play('gong');
    }
    if (score > 0) {
      onUpdateChallengeStats(
        (curr) => ({
          mentalBestScore: Math.max(curr.mentalBestScore, score),
        }),
        Math.round(score / 4),
      );
    }
  }, [finished, score, onUpdateChallengeStats]);

  const handleTileTap = (id: string) => {
    if (!running) return;
    const tile = tiles.find((t) => t.id === id && !t.used);
    if (!tile) return;
    setErr(null);

    if (selId === null) {
      soundEngine.play('tick');
      setSelId(id);
      return;
    }
    if (selId === id) {
      setSelId(null);
      setSelOp(null);
      return;
    }
    if (!selOp) {
      soundEngine.play('tick');
      setSelId(id);
      return;
    }

    const t1 = tiles.find((t) => t.id === selId);
    if (!t1) return;
    const res = evaluateCifrasOperation(t1.val, selOp, tile.val);
    if (!res.ok) {
      soundEngine.play('error');
      setErr(res.reason);
      setSelOp(null);
      return;
    }

    if (res.result === target) {
      const nextCombo = combo + 1;
      const mult = nextCombo >= 5 ? 3 : nextCombo >= 3 ? 2 : 1;
      const gained = 10 * mult;
      soundEngine.play('combo');
      setCombo(nextCombo);
      setScore((s) => s + gained);
      loadNextPuzzle();
      return;
    }

    soundEngine.play('tile');
    const newId = `mres_${Date.now()}_${Math.random()}`;
    setTiles((prev) => [
      ...prev.map((t) =>
        t.id === t1.id || t.id === tile.id ? { ...t, used: true } : t,
      ),
      { id: newId, val: res.result, used: false },
    ]);
    setSelId(null);
    setSelOp(null);
  };

  const resetCurrentPuzzle = () => {
    if (!running) return;
    soundEngine.play('undo');
    setTiles(
      initialNums.map((v, idx) => ({
        id: `m_${idx}_${Date.now()}`,
        val: v,
        used: false,
      })),
    );
    setSelId(null);
    setSelOp(null);
    setErr(null);
  };

  return (
    <div className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Timer className="w-5 h-5 text-amber-400" />
            <span>Cálculo Mental Express (60s)</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Alcanza cada objetivo exacto lo más rápido posible para multiplicar
            tu combo.
          </p>
        </div>

        <div className="flex items-center gap-6 font-mono tabular-nums">
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Tiempo
            </div>
            <div
              className={`text-2xl font-extrabold ${
                timeLeft <= 10 && running
                  ? 'text-rose-500 drop-shadow-[0_0_12px_rgba(244,63,94,0.65)]'
                  : 'text-white'
              }`}
            >
              {timeLeft}s
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Puntos (Combo ×{combo >= 5 ? 3 : combo >= 3 ? 2 : 1})
            </div>
            <div className="text-2xl font-extrabold text-amber-400">{score}</div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Récord
            </div>
            <div className="text-xl font-extrabold text-cyan-300">
              {Math.max(stats.mentalBestScore, score)}
            </div>
          </div>
        </div>
      </div>

      {!running ? (
        <div className="py-8 flex flex-col items-center justify-center gap-4 text-center">
          {finished ? (
            <>
              <Sparkles className="w-10 h-10 text-amber-400" />
              <div className="text-2xl font-extrabold text-white">
                ¡Tiempo! Puntuación final: {score} pts
              </div>
              <p className="text-sm text-slate-400">
                Tu marca máxima en Cálculo Express es{' '}
                {Math.max(stats.mentalBestScore, score)} puntos.
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-300 max-w-md">
              Tienes 60 segundos para resolver tantos objetivos exactos como
              puedas usando 4 números. Cada acierto consecutivo aumenta el
              multiplicador.
            </p>
          )}
          <button
            type="button"
            onClick={startSession}
            className="inline-flex items-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm uppercase tracking-wide cursor-pointer"
          >
            <Play className="w-4 h-4" />
            <span>{finished ? 'Repetir contrarreloj' : 'Iniciar 60 segundos'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="text-center">
            <div className="text-xs uppercase tracking-wider text-slate-400">
              Objetivo exacto
            </div>
            <div className="text-5xl font-mono font-extrabold text-amber-400 tabular-nums mt-1">
              {target}
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-3">
            {tiles.map((t) => {
              if (t.used) return null;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleTileTap(t.id)}
                  className={`min-w-[64px] h-15 px-4 rounded-xl font-mono font-extrabold text-2xl text-white tabular-nums cursor-pointer ${
                    selId === t.id ? 'game-tile-selected' : 'game-tile'
                  }`}
                >
                  {t.val}
                </button>
              );
            })}
          </div>

          <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="font-mono font-bold text-lg text-cyan-300 px-1">
              {selId
                ? `${tiles.find((t) => t.id === selId)?.val ?? ''} ${selOp ? formatOpSymbol(selOp) : ''}`
                : 'Selecciona ficha y operador'}
            </div>
            <div className="flex gap-2">
              {(['+', '-', '*', '/'] as const).map((op) => (
                <button
                  key={op}
                  type="button"
                  disabled={selId === null}
                  onClick={() => setSelOp(op)}
                  className={`w-11 h-11 rounded-lg font-mono font-extrabold text-lg border cursor-pointer disabled:opacity-40 ${
                    selOp === op
                      ? 'bg-amber-500 text-slate-950 border-amber-300'
                      : 'bg-slate-800 text-cyan-300 border-slate-700'
                  }`}
                >
                  {formatOpSymbol(op)}
                </button>
              ))}
            </div>
          </div>

          {err && <p className="text-xs text-rose-400 font-medium">{err}</p>}

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={resetCurrentPuzzle}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reiniciar fichas</span>
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.play('undo');
                setCombo(0);
                loadNextPuzzle();
              }}
              className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-300 cursor-pointer"
            >
              Saltar objetivo (reinicia combo)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function WordLadderChallenge({
  dictStats: _dictStats,
  stats,
  onUpdateChallengeStats,
}: {
  dictStats: DictionaryStats;
  stats: ChallengeStats;
  onUpdateChallengeStats: ChallengesHubProps['onUpdateChallengeStats'];
}) {
  const [chain, setChain] = useState<string[]>([]);
  const [nextInput, setNextInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checkingStep, setCheckingStep] = useState(false);
  const [suggestions, setSuggestions] = useState<string[] | null>(null);

  const startNewLadder = useCallback(() => {
    let seed = dictionaryEngine.pickRandomBaseWord(4, 4) ?? 'CASA';
    for (let i = 0; i < 12; i++) {
      const cand = dictionaryEngine.pickRandomBaseWord(4, 4);
      if (cand && dictionaryEngine.findLadderNeighbors(cand, 4).length >= 2) {
        seed = cand;
        break;
      }
    }
    soundEngine.play('tile');
    setChain([seed]);
    setNextInput('');
    setErrorMsg(null);
    setSuggestions(null);
    setCheckingStep(false);
  }, []);

  useEffect(() => {
    if (chain.length === 0) {
      startNewLadder();
    }
  }, [chain.length, startNewLadder]);

  const currentWord = chain[chain.length - 1] ?? '';

  const submitWord = async (rawWord: string) => {
    if (checkingStep) return;
    const clean = normalizeWord(rawWord).replace(/[^A-ZÑ]/g, '');
    setErrorMsg(null);
    if (!currentWord) return;

    if (clean.length !== currentWord.length) {
      soundEngine.play('error');
      setErrorMsg(
        `La palabra debe tener exactamente ${currentWord.length} letras.`,
      );
      return;
    }

    let diffs = 0;
    for (let i = 0; i < clean.length; i++) {
      if (clean[i] !== currentWord[i]) diffs++;
    }
    if (diffs !== 1) {
      soundEngine.play('error');
      setErrorMsg(
        `Solo puedes cambiar exactamente 1 letra respecto a "${currentWord}".`,
      );
      return;
    }

    if (chain.includes(clean)) {
      soundEngine.play('error');
      setErrorMsg(`"${clean}" ya está en tu escalera actual.`);
      return;
    }

    setCheckingStep(true);
    const res = await verifyWordViaApi(clean);
    setCheckingStep(false);

    if (!res.ok) {
      soundEngine.play('error');
      setErrorMsg(res.error);
      return;
    }
    if (!res.valid) {
      soundEngine.play('error');
      setErrorMsg(`"${clean}" no es válida: ${res.reason}`);
      return;
    }

    const updated = [...chain, clean];
    soundEngine.play('wordHit');
    setChain(updated);
    setNextInput('');
    setSuggestions(null);

    const stepsMade = updated.length - 1;
    onUpdateChallengeStats(
      (curr) => ({
        ladderBestChain: Math.max(curr.ladderBestChain, stepsMade),
      }),
      2,
    );
  };

  return (
    <div className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-lg font-bold text-white">Escalera Léxica</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Encadena palabras válidas cambiando exactamente una letra en cada
            paso sin repetir.
          </p>
        </div>
        <div className="flex items-center gap-6 font-mono tabular-nums">
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Pasos actuales
            </div>
            <div className="text-2xl font-extrabold text-amber-400">
              {Math.max(0, chain.length - 1)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Mejor cadena
            </div>
            <div className="text-xl font-extrabold text-cyan-300">
              {stats.ladderBestChain}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 bg-slate-950/60 border border-slate-800 rounded-xl p-4">
        {chain.map((w, idx) => (
          <div key={`${w}_${idx}`} className="flex items-center gap-2">
            <span
              className={`px-3 py-1.5 rounded-lg font-mono font-extrabold text-base border ${
                idx === chain.length - 1
                  ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                  : 'bg-slate-900 text-slate-200 border-slate-700'
              }`}
            >
              {w}
            </span>
            {idx < chain.length - 1 && (
              <ArrowRight className="w-4 h-4 text-slate-500" />
            )}
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitWord(nextInput);
        }}
        className="flex flex-col sm:flex-row gap-3"
      >
        <input
          type="text"
          maxLength={currentWord.length || 4}
          value={nextInput}
          onChange={(e) => setNextInput(e.target.value.toUpperCase())}
          placeholder={`Cambia 1 letra de ${currentWord}...`}
          className="flex-1 min-h-[48px] px-4 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 outline-none font-mono font-bold text-lg tracking-widest uppercase text-white"
        />
        <button
          type="submit"
          disabled={checkingStep}
          className="min-h-[48px] px-6 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-bold text-sm whitespace-nowrap cursor-pointer"
        >
          {checkingStep ? 'Verificando…' : 'Añadir peldaño'}
        </button>
      </form>

      {errorMsg && (
        <p className="text-xs text-rose-400 font-medium">{errorMsg}</p>
      )}

      {suggestions && (
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2">
          <div className="text-xs font-semibold text-amber-300">
            Posibles siguientes palabras válidas (pulsa una para continuar):
          </div>
          {suggestions.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {suggestions.slice(0, 14).map((cand) => (
                <button
                  key={cand}
                  type="button"
                  onClick={() => void submitWord(cand)}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 font-mono text-xs font-bold text-cyan-200 cursor-pointer"
                >
                  {cand}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              No quedan opciones nuevas sin repetir desde {currentWord}.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
        <button
          type="button"
          onClick={() => {
            soundEngine.play('wildcard');
            const avail = dictionaryEngine
              .findLadderNeighbors(currentWord, 30)
              .filter((w) => !chain.includes(w));
            setSuggestions(avail);
          }}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-300 cursor-pointer"
        >
          <Lightbulb className="w-4 h-4" />
          <span>Ver pistas de salida</span>
        </button>
        <button
          type="button"
          onClick={startNewLadder}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
        >
          <Shuffle className="w-4 h-4 text-cyan-400" />
          <span>Nueva palabra inicial</span>
        </button>
      </div>
    </div>
  );
}

function WordFamilyChallenge({
  dictStats: _dictStats,
  stats,
  onUpdateChallengeStats,
}: {
  dictStats: DictionaryStats;
  stats: ChallengeStats;
  onUpdateChallengeStats: ChallengesHubProps['onUpdateChallengeStats'];
}) {
  const [rootWord, setRootWord] = useState<string>('CANTAR');
  const [familyPool, setFamilyPool] = useState<RackWordMatch[]>([]);
  const [foundWords, setFoundWords] = useState<string[]>([]);
  const [guess, setGuess] = useState('');
  const [timeLeft, setTimeLeft] = useState(45);
  const [active, setActive] = useState(false);
  const [finished, setFinished] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [checkingGuess, setCheckingGuess] = useState(false);

  const startRound = () => {
    let picked = 'CANTAR';
    let fam: RackWordMatch[] = [];
    for (let i = 0; i < 20; i++) {
      const cand = dictionaryEngine.pickRandomBaseWord(4, 6);
      if (!cand) continue;
      const list = dictionaryEngine.getWordFamily(cand);
      if (list.length >= 6) {
        picked = cand;
        fam = list;
        break;
      }
    }
    if (fam.length === 0) {
      fam = dictionaryEngine.getWordFamily(picked);
    }
    soundEngine.play('gong');
    setRootWord(picked);
    setFamilyPool(fam);
    setFoundWords([]);
    setGuess('');
    setTimeLeft(45);
    setActive(true);
    setFinished(false);
    setFeedback(null);
  };

  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setActive(false);
          setFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [active]);

  useEffect(() => {
    if (!finished) return;
    if (foundWords.length >= 4) {
      soundEngine.play('victory');
    } else if (foundWords.length === 0) {
      soundEngine.play('defeat');
    } else {
      soundEngine.play('gong');
    }
    if (foundWords.length > 0) {
      onUpdateChallengeStats(
        (curr) => ({
          familyBestCount: Math.max(curr.familyBestCount, foundWords.length),
        }),
        foundWords.length * 2,
      );
    }
  }, [finished, foundWords.length, onUpdateChallengeStats]);

  const handleSubmitGuess = async () => {
    if (!active || checkingGuess) return;
    const clean = normalizeWord(guess).replace(/[^A-ZÑ]/g, '');
    setGuess('');
    if (!clean) return;
    if (foundWords.includes(clean)) {
      soundEngine.play('error');
      setFeedback(`Ya habías encontrado "${clean}".`);
      return;
    }
    const inPool = familyPool.find((m) => m.word === clean);
    if (inPool) {
      soundEngine.play('wordHit');
      setFoundWords((prev) => [...prev, clean]);
      setFeedback(`¡Correcto! ${inPool.word} (${inPool.detail})`);
      return;
    }
    const stem = rootWord.slice(0, Math.max(3, rootWord.length - 2));
    if (clean.includes(stem)) {
      setCheckingGuess(true);
      const apiRes = await verifyWordViaApi(clean);
      setCheckingGuess(false);
      if (apiRes.ok && apiRes.valid) {
        soundEngine.play('wordHit');
        setFoundWords((prev) => [...prev, clean]);
        setFeedback(`¡Correcto! ${clean} (${apiRes.reason})`);
        return;
      }
      if (!apiRes.ok) {
        soundEngine.play('error');
        setFeedback(apiRes.error);
        return;
      }
    }
    soundEngine.play('error');
    setFeedback(`"${clean}" no forma parte de la familia de ${rootWord}.`);
  };

  return (
    <div className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-lg font-bold text-white">
            Cazador de Familia Léxica
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Escribe en 45s todos los plurales, femeninos, conjugaciones y
            derivados de la raíz dada.
          </p>
        </div>
        <div className="flex items-center gap-6 font-mono tabular-nums">
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Tiempo
            </div>
            <div
              className={`text-2xl font-extrabold ${
                timeLeft <= 10 && active
                  ? 'text-rose-500 drop-shadow-[0_0_12px_rgba(244,63,94,0.65)]'
                  : 'text-white'
              }`}
            >
              {timeLeft}s
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Encontradas
            </div>
            <div className="text-2xl font-extrabold text-amber-400">
              {foundWords.length} / {familyPool.length || '—'}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Récord
            </div>
            <div className="text-xl font-extrabold text-cyan-300">
              {Math.max(stats.familyBestCount, foundWords.length)}
            </div>
          </div>
        </div>
      </div>

      {!active && !finished ? (
        <div className="py-8 flex flex-col items-center justify-center gap-4 text-center">
          <p className="text-sm text-slate-300 max-w-md">
            Te mostraremos una raíz española del diccionario. Tienes 45 segundos
            para cazar tantas palabras derivadas, plurales o conjugaciones como
            recuerdes.
          </p>
          <button
            type="button"
            onClick={startRound}
            className="inline-flex items-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-sm uppercase tracking-wide cursor-pointer"
          >
            <Play className="w-4 h-4" />
            <span>Comenzar caza léxica</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="text-center bg-slate-950/70 border border-slate-800 rounded-xl p-4">
            <div className="text-xs uppercase tracking-wider text-slate-400">
              Palabra raíz
            </div>
            <div className="text-4xl font-mono font-extrabold text-amber-400 tracking-widest mt-1">
              {rootWord}
            </div>
          </div>

          {active && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSubmitGuess();
              }}
              className="flex flex-col sm:flex-row gap-3"
            >
              <input
                type="text"
                maxLength={12}
                value={guess}
                onChange={(e) => setGuess(e.target.value.toUpperCase())}
                placeholder={`Ej: derivados o formas de ${rootWord}...`}
                className="flex-1 min-h-[48px] px-4 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 outline-none font-mono font-bold text-lg uppercase text-white"
              />
              <button
                type="submit"
                disabled={checkingGuess}
                className="min-h-[48px] px-6 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-sm cursor-pointer"
              >
                {checkingGuess ? 'Verificando…' : 'Validar forma'}
              </button>
            </form>
          )}

          {feedback && (
            <p className="text-xs text-cyan-200 font-medium">{feedback}</p>
          )}

          {foundWords.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-emerald-300">
                Formas cazadas ({foundWords.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {foundWords.map((w) => (
                  <span
                    key={w}
                    className="px-2.5 py-1 rounded-lg bg-emerald-950/40 border border-emerald-500/40 font-mono text-xs font-bold text-emerald-200"
                  >
                    {w}
                  </span>
                ))}
              </div>
            </div>
          )}

          {finished && (
            <div className="space-y-3 pt-3 border-t border-slate-800">
              <div className="text-xs font-semibold text-slate-300">
                Todas las formas válidas de {rootWord} ({familyPool.length}):
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto">
                {familyPool.map((m) => {
                  const hit = foundWords.includes(m.word);
                  return (
                    <span
                      key={m.word}
                      title={m.detail}
                      className={`px-2 py-1 rounded-md font-mono text-xs border ${
                        hit
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 font-bold'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      {m.word}
                    </span>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={startRound}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Probar otra raíz</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function RackFeverChallenge({
  stats,
  onUpdateChallengeStats,
}: {
  stats: ChallengeStats;
  onUpdateChallengeStats: ChallengesHubProps['onUpdateChallengeStats'];
}) {
  const [rack, setRack] = useState<string[]>(() =>
    dictionaryEngine.generateLetrasRack(4),
  );
  const [possibleSet, setPossibleSet] = useState<Set<string>>(() => new Set());
  const [foundWords, setFoundWords] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [timeLeft, setTimeLeft] = useState(60);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const startSession = () => {
    const nextRack = dictionaryEngine.generateLetrasRack(4);
    const localHits = dictionaryEngine
      .findValidWordsForRack(nextRack, 80)
      .filter((m) => m.word.length >= 3)
      .map((m) => m.word);
    soundEngine.play('gong');
    setRack(nextRack);
    setPossibleSet(new Set(localHits));
    setFoundWords([]);
    setDraft('');
    setTimeLeft(60);
    setFinished(false);
    setRunning(true);
    setFeedback(null);
  };

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setRunning(false);
          setFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (!finished) return;
    if (foundWords.length >= 5) {
      soundEngine.play('victory');
    } else if (foundWords.length === 0) {
      soundEngine.play('defeat');
    } else {
      soundEngine.play('gong');
    }
    if (foundWords.length > 0) {
      onUpdateChallengeStats(
        (curr) => ({
          feverBestCount: Math.max(curr.feverBestCount, foundWords.length),
        }),
        foundWords.length * 2,
      );
    }
  }, [finished, foundWords.length, onUpdateChallengeStats]);

  const canBuildFromRack = (word: string, letters: string[]): boolean => {
    const pool = [...letters];
    for (const ch of word) {
      const idx = pool.indexOf(ch);
      if (idx === -1) return false;
      pool.splice(idx, 1);
    }
    return true;
  };

  const handleSubmit = async () => {
    if (!running || checking) return;
    const clean = normalizeWord(draft).replace(/[^A-ZÑ]/g, '');
    setDraft('');
    if (clean.length < 3) {
      soundEngine.play('error');
      setFeedback('Mínimo 3 letras para puntuar.');
      return;
    }
    if (foundWords.includes(clean)) {
      soundEngine.play('error');
      setFeedback(`Ya encontraste "${clean}".`);
      return;
    }
    if (!canBuildFromRack(clean, rack)) {
      soundEngine.play('error');
      setFeedback(`"${clean}" usa letras que no están en el atril.`);
      return;
    }
    if (possibleSet.has(clean)) {
      soundEngine.play('wordHit');
      setFoundWords((prev) => [...prev, clean]);
      setFeedback(`¡Válida! +${clean.length} letras (${clean}).`);
      return;
    }
    setChecking(true);
    const res = await verifyWordViaApi(clean, rack);
    setChecking(false);
    if (res.ok && res.valid) {
      soundEngine.play('wordHit');
      setFoundWords((prev) => [...prev, clean]);
      setFeedback(`¡Válida según Gemini! (${clean}).`);
    } else {
      soundEngine.play('error');
      setFeedback(
        res.ok
          ? `"${clean}" no fue aceptada.`
          : res.error,
      );
    }
  };

  return (
    <div className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Flame className="w-5 h-5 text-amber-400" />
            <span>Fiebre de Atril (60s)</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Encuentra tantas palabras válidas de 3 o más letras como puedas en
            un mismo atril de 10 fichas.
          </p>
        </div>
        <div className="flex items-center gap-6 font-mono tabular-nums">
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Tiempo
            </div>
            <div
              className={`text-2xl font-extrabold ${
                timeLeft <= 10 && running
                  ? 'text-rose-500 drop-shadow-[0_0_12px_rgba(244,63,94,0.65)]'
                  : 'text-white'
              }`}
            >
              {timeLeft}s
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Palabras
            </div>
            <div className="text-2xl font-extrabold text-amber-400">
              {foundWords.length}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Récord
            </div>
            <div className="text-xl font-extrabold text-cyan-300">
              {Math.max(stats.feverBestCount, foundWords.length)}
            </div>
          </div>
        </div>
      </div>

      {!running ? (
        <div className="py-8 flex flex-col items-center justify-center gap-4 text-center">
          {finished ? (
            <>
              <Sparkles className="w-10 h-10 text-amber-400" />
              <div className="text-2xl font-extrabold text-white">
                ¡Tiempo agotado! {foundWords.length} palabras válidas
              </div>
              {foundWords.length > 0 && (
                <div className="flex flex-wrap justify-center gap-1.5 max-w-lg">
                  {foundWords.map((w) => (
                    <span
                      key={w}
                      className="px-2.5 py-1 rounded-lg bg-emerald-950/50 border border-emerald-500/40 font-mono text-xs font-bold text-emerald-200"
                    >
                      {w}
                    </span>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-slate-300 max-w-md">
              Un atril de 10 letras y 60 segundos en el reloj. Escribe sin
              parar para sumar tu récord de palabras válidas sin repetir.
            </p>
          )}
          <button
            type="button"
            onClick={startSession}
            className="inline-flex items-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm uppercase tracking-wide cursor-pointer"
          >
            <Play className="w-4 h-4" />
            <span>{finished ? 'Nuevo atril 60s' : 'Iniciar Fiebre de Atril'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-center gap-2">
            {rack.map((ch, idx) => (
              <button
                key={`${ch}_${idx}`}
                type="button"
                onClick={() => {
                  soundEngine.play('tile');
                  setDraft((d) => (d + ch).slice(0, 10));
                }}
                className="w-11 h-12 sm:w-12 sm:h-14 rounded-xl game-tile font-mono font-extrabold text-xl text-white flex items-center justify-center cursor-pointer"
              >
                {ch}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmit();
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              maxLength={10}
              value={draft}
              onChange={(e) => setDraft(e.target.value.toUpperCase())}
              placeholder="Escribe palabras del atril…"
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 outline-none font-mono font-bold text-lg uppercase text-white"
            />
            <button
              type="submit"
              disabled={checking}
              className="min-h-[48px] px-6 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-bold text-sm cursor-pointer"
            >
              {checking ? 'Validando…' : 'Añadir palabra'}
            </button>
          </form>

          {feedback && (
            <p className="text-xs font-medium text-cyan-200">{feedback}</p>
          )}

          {foundWords.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {foundWords.map((w) => (
                <span
                  key={w}
                  className="px-2.5 py-1 rounded-lg bg-emerald-950/45 border border-emerald-500/40 font-mono text-xs font-bold text-emerald-200"
                >
                  {w}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const SPANISH_QWERTY_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Ñ'],
  ['ENTRAR', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'BORRAR'],
];

type LetterHintState = 'correct' | 'present' | 'absent';

function evaluateWordleRow(guess: string, target: string): LetterHintState[] {
  const res: LetterHintState[] = Array(5).fill('absent');
  const pool = target.split('');
  for (let i = 0; i < 5; i++) {
    if (guess[i] === pool[i]) {
      res[i] = 'correct';
      pool[i] = '_';
    }
  }
  for (let i = 0; i < 5; i++) {
    if (res[i] === 'correct') continue;
    const idx = pool.indexOf(guess[i]);
    if (idx !== -1) {
      res[i] = 'present';
      pool[idx] = '_';
    }
  }
  return res;
}

function Enigma5Challenge({
  stats,
  onUpdateChallengeStats,
}: {
  stats: ChallengeStats;
  onUpdateChallengeStats: ChallengesHubProps['onUpdateChallengeStats'];
}) {
  const [secret, setSecret] = useState<string>(
    () => dictionaryEngine.pickRandomBaseWord(5, 5) ?? 'PLATO',
  );
  const [guesses, setGuesses] = useState<string[]>([]);
  const [current, setCurrent] = useState('');
  const [status, setStatus] = useState<'playing' | 'won' | 'lost'>('playing');
  const [notice, setNotice] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const startNewGame = useCallback(() => {
    const picked = dictionaryEngine.pickRandomBaseWord(5, 5) ?? 'PLATO';
    soundEngine.play('tile');
    setSecret(picked);
    setGuesses([]);
    setCurrent('');
    setStatus('playing');
    setNotice(null);
    setChecking(false);
  }, []);

  const submitGuess = useCallback(async () => {
    if (status !== 'playing' || checking) return;
    const clean = normalizeWord(current).replace(/[^A-ZÑ]/g, '');
    if (clean.length !== 5) {
      soundEngine.play('error');
      setNotice('Introduce exactamente 5 letras.');
      return;
    }

    let valid = clean === secret || dictionaryEngine.validateWord(clean).valid;
    if (!valid) {
      setChecking(true);
      const apiRes = await verifyWordViaApi(clean);
      setChecking(false);
      if (!apiRes.ok) {
        soundEngine.play('error');
        setNotice(apiRes.error);
        return;
      }
      valid = apiRes.valid;
    }

    if (!valid) {
      soundEngine.play('error');
      setNotice(`"${clean}" no aparece en el diccionario español.`);
      return;
    }

    const nextGuesses = [...guesses, clean];
    setGuesses(nextGuesses);
    setCurrent('');
    setNotice(null);

    if (clean === secret) {
      soundEngine.play('victory');
      setStatus('won');
      setNotice(`¡Descifrada en ${nextGuesses.length} intentos! (+12 pts)`);
      onUpdateChallengeStats(
        (curr) => ({ enigmaSolvedCount: curr.enigmaSolvedCount + 1 }),
        12,
      );
    } else if (nextGuesses.length >= 6) {
      soundEngine.play('defeat');
      setStatus('lost');
      setNotice(`Fin de intentos. La palabra secreta era ${secret}.`);
    } else {
      soundEngine.play('tile');
    }
  }, [status, checking, current, secret, guesses, onUpdateChallengeStats]);

  const handleKeyPress = useCallback(
    (key: string) => {
      if (status !== 'playing' || checking) return;
      if (key === 'ENTRAR' || key === 'ENTER') {
        void submitGuess();
        return;
      }
      if (key === 'BORRAR' || key === 'BACKSPACE') {
        setCurrent((c) => c.slice(0, -1));
        setNotice(null);
        return;
      }
      const ch = normalizeWord(key).replace(/[^A-ZÑ]/g, '');
      if (ch.length === 1 && current.length < 5) {
        soundEngine.play('tick');
        setCurrent((c) => c + ch);
        setNotice(null);
      }
    },
    [status, checking, submitGuess, current.length],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        handleKeyPress('ENTER');
      } else if (e.key === 'Backspace') {
        handleKeyPress('BACKSPACE');
      } else if (/^[a-zA-ZñÑáéíóúÁÉÍÓÚ]$/.test(e.key)) {
        handleKeyPress(e.key);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleKeyPress]);

  const keyColorMap = useMemo(() => {
    const map = new Map<string, LetterHintState>();
    const rank: Record<LetterHintState, number> = {
      absent: 1,
      present: 2,
      correct: 3,
    };
    for (const g of guesses) {
      const states = evaluateWordleRow(g, secret);
      for (let i = 0; i < 5; i++) {
        const ch = g[i];
        const prev = map.get(ch);
        if (!prev || rank[states[i]] > rank[prev]) {
          map.set(ch, states[i]);
        }
      }
    }
    return map;
  }, [guesses, secret]);

  return (
    <div className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-lg font-bold text-white">
            Wordle del Plató · Enigma 5
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Adivina la palabra secreta de 5 letras en máximo 6 intentos.
          </p>
        </div>
        <div className="flex items-center gap-4 font-mono tabular-nums">
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Resueltas
            </div>
            <div className="text-xl font-extrabold text-emerald-400">
              {stats.enigmaSolvedCount}
            </div>
          </div>
          <button
            type="button"
            onClick={startNewGame}
            className="min-h-[40px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-cyan-300 cursor-pointer"
          >
            Nueva palabra
          </button>
        </div>
      </div>

      <div className="flex flex-col items-center gap-1.5">
        {Array.from({ length: 6 }).map((_, rowIdx) => {
          const submitted = guesses[rowIdx];
          const isActiveRow = status === 'playing' && rowIdx === guesses.length;
          const rowText = submitted ?? (isActiveRow ? current : '');
          const hints = submitted ? evaluateWordleRow(submitted, secret) : null;
          return (
            <div key={rowIdx} className="flex gap-1.5">
              {Array.from({ length: 5 }).map((__, colIdx) => {
                const ch = rowText[colIdx] ?? '';
                const st = hints ? hints[colIdx] : null;
                return (
                  <div
                    key={colIdx}
                    className={`w-12 h-12 sm:w-14 sm:h-14 rounded-xl border-2 font-mono font-black text-2xl flex items-center justify-center transition-colors ${
                      st === 'correct'
                        ? 'bg-emerald-500/85 border-emerald-300 text-slate-950'
                        : st === 'present'
                          ? 'bg-amber-400/85 border-amber-200 text-slate-950'
                          : st === 'absent'
                            ? 'bg-slate-800 border-slate-700 text-slate-400'
                            : ch
                              ? 'bg-slate-900 border-cyan-400 text-white'
                              : 'bg-slate-950/75 border-slate-800 text-slate-600'
                    }`}
                  >
                    {ch}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {notice && (
        <div
          className={`text-center text-xs sm:text-sm font-semibold px-3 py-2 rounded-xl border ${
            status === 'won'
              ? 'bg-emerald-950/40 border-emerald-500/45 text-emerald-200'
              : status === 'lost'
                ? 'bg-rose-950/40 border-rose-500/45 text-rose-200'
                : 'bg-slate-950/70 border-slate-700 text-amber-200'
          }`}
        >
          {notice}
        </div>
      )}

      <div className="space-y-1.5 max-w-lg mx-auto">
        {SPANISH_QWERTY_ROWS.map((row, rIdx) => (
          <div key={rIdx} className="flex justify-center gap-1">
            {row.map((key) => {
              const st = keyColorMap.get(key);
              const isAction = key === 'ENTRAR' || key === 'BORRAR';
              return (
                <button
                  key={key}
                  type="button"
                  disabled={checking || status !== 'playing'}
                  onClick={() => handleKeyPress(key)}
                  className={`min-h-[42px] rounded-lg font-mono font-bold text-xs sm:text-sm border transition-colors cursor-pointer disabled:opacity-50 ${
                    isAction ? 'px-2.5 sm:px-3 bg-cyan-500/20 border-cyan-500/50 text-cyan-200' : 'flex-1 max-w-[44px]'
                  } ${
                    st === 'correct'
                      ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                      : st === 'present'
                        ? 'bg-amber-400 text-slate-950 border-amber-200'
                        : st === 'absent'
                          ? 'bg-slate-900 text-slate-500 border-slate-800'
                          : !isAction
                            ? 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700'
                            : ''
                  }`}
                >
                  {key === 'BORRAR' ? '⌫' : key === 'ENTRAR' ? 'OK' : key}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function ChainedWordsChallenge({
  stats,
  onUpdateChallengeStats,
}: {
  stats: ChallengeStats;
  onUpdateChallengeStats: ChallengesHubProps['onUpdateChallengeStats'];
}) {
  const [chain, setChain] = useState<string[]>([]);
  const [turnTime, setTurnTime] = useState(15);
  const [active, setActive] = useState(false);
  const [finished, setFinished] = useState(false);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const startSession = () => {
    const seed = dictionaryEngine.pickRandomBaseWord(5, 7) ?? 'PLATO';
    soundEngine.play('gong');
    setChain([seed]);
    setTurnTime(15);
    setActive(true);
    setFinished(false);
    setInput('');
    setError(null);
  };

  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => {
      setTurnTime((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setActive(false);
          setFinished(true);
          soundEngine.play('defeat');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [active]);

  const currentWord = chain[chain.length - 1] ?? '';
  const requiredInitial = currentWord.slice(-1);

  const handleSubmit = async () => {
    if (!active || checking || !requiredInitial) return;
    const clean = normalizeWord(input).replace(/[^A-ZÑ]/g, '');
    setInput('');
    if (clean.length < 3) {
      soundEngine.play('error');
      setError('Usa palabras de al menos 3 letras.');
      return;
    }
    if (!clean.startsWith(requiredInitial)) {
      soundEngine.play('error');
      setError(`Debe empezar por "${requiredInitial}".`);
      return;
    }
    if (chain.includes(clean)) {
      soundEngine.play('error');
      setError(`"${clean}" ya fue usada en esta cadena.`);
      return;
    }

    let valid = dictionaryEngine.validateWord(clean).valid;
    if (!valid) {
      setChecking(true);
      const res = await verifyWordViaApi(clean);
      setChecking(false);
      if (!res.ok) {
        soundEngine.play('error');
        setError(res.error);
        return;
      }
      valid = res.valid;
    }
    if (!valid) {
      soundEngine.play('error');
      setError(`"${clean}" no figura en el diccionario.`);
      return;
    }

    const updated = [...chain, clean];
    const linksMade = updated.length - 1;
    soundEngine.play('wordHit');
    setChain(updated);
    setTurnTime(15);
    setError(null);
    onUpdateChallengeStats(
      (curr) => ({ chainBestLength: Math.max(curr.chainBestLength, linksMade) }),
      2,
    );
  };

  return (
    <div className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-lg font-bold text-white">
            Palabras Encadenadas (15s/turno)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Cada palabra debe empezar por la última letra de la anterior sin
            repetir antes de que expire el turno.
          </p>
        </div>
        <div className="flex items-center gap-6 font-mono tabular-nums">
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Turno
            </div>
            <div
              className={`text-2xl font-extrabold ${
                active && turnTime <= 5 ? 'text-rose-400' : 'text-white'
              }`}
            >
              {active ? `${turnTime}s` : '—'}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Cadena
            </div>
            <div className="text-2xl font-extrabold text-amber-400">
              {Math.max(0, chain.length - 1)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Récord
            </div>
            <div className="text-xl font-extrabold text-cyan-300">
              {Math.max(stats.chainBestLength, Math.max(0, chain.length - 1))}
            </div>
          </div>
        </div>
      </div>

      {!active ? (
        <div className="py-8 flex flex-col items-center justify-center gap-4 text-center">
          {finished ? (
            <div className="space-y-2">
              <div className="text-2xl font-extrabold text-white">
                ¡Cadena finalizada con {Math.max(0, chain.length - 1)} enlaces!
              </div>
              <p className="text-xs text-slate-400">
                Última palabra: <strong className="text-amber-300">{currentWord}</strong>
              </p>
            </div>
          ) : (
            <p className="text-sm text-slate-300 max-w-md">
              Tienes 15 segundos por palabra. Encadena vocabulario sin repetir y
              amplía tu récord histórico.
            </p>
          )}
          <button
            type="button"
            onClick={startSession}
            className="inline-flex items-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-sm uppercase tracking-wide cursor-pointer"
          >
            <Play className="w-4 h-4" />
            <span>{finished ? 'Nueva cadena' : 'Empezar cadena'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="text-center bg-slate-950/75 border border-slate-800 rounded-xl p-4">
            <div className="text-xs uppercase tracking-wider text-slate-400">
              Siguiente palabra debe empezar por «{requiredInitial}»
            </div>
            <div className="text-3xl sm:text-4xl font-mono font-extrabold text-amber-300 tracking-wider mt-1">
              {currentWord}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmit();
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              maxLength={14}
              value={input}
              onChange={(e) => setInput(e.target.value.toUpperCase())}
              placeholder={`Palabra que empiece por ${requiredInitial}…`}
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 outline-none font-mono font-bold text-lg uppercase text-white"
            />
            <button
              type="submit"
              disabled={checking}
              className="min-h-[48px] px-6 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-sm cursor-pointer"
            >
              {checking ? 'Verificando…' : 'Encadenar'}
            </button>
          </form>

          {error && <p className="text-xs font-medium text-rose-400">{error}</p>}

          <div className="flex flex-wrap gap-1.5">
            {chain.slice(-12).map((w, idx) => (
              <span
                key={`${w}_${idx}`}
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 font-mono text-xs font-bold text-cyan-200"
              >
                {w}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface EquationPuzzle {
  a: number;
  b: number;
  op: CifrasOperator;
  result: number;
}

function generateEquationPuzzle(): EquationPuzzle {
  const ops: CifrasOperator[] = ['+', '-', '*', '/'];
  for (let attempt = 0; attempt < 40; attempt++) {
    const op = ops[Math.floor(Math.random() * ops.length)];
    let a = Math.floor(2 + Math.random() * 25);
    let b = Math.floor(2 + Math.random() * 14);
    if (op === '/') {
      b = Math.floor(2 + Math.random() * 11);
      a = b * Math.floor(2 + Math.random() * 14);
    } else if (op === '-' && a <= b) {
      a = b + Math.floor(2 + Math.random() * 20);
    }
    const ev = evaluateCifrasOperation(a, op, b);
    if (ev.ok && ev.result !== a && ev.result !== b) {
      return { a, b, op, result: ev.result };
    }
  }
  return { a: 12, b: 4, op: '*', result: 48 };
}

function HiddenEquationChallenge({
  stats,
  onUpdateChallengeStats,
}: {
  stats: ChallengeStats;
  onUpdateChallengeStats: ChallengesHubProps['onUpdateChallengeStats'];
}) {
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [timeLeft, setTimeLeft] = useState(45);
  const [streak, setStreak] = useState(0);
  const [bestSessionStreak, setBestSessionStreak] = useState(0);
  const [puzzle, setPuzzle] = useState<EquationPuzzle>(() =>
    generateEquationPuzzle(),
  );
  const [feedback, setFeedback] = useState<string | null>(null);

  const startSession = () => {
    soundEngine.play('gong');
    setStreak(0);
    setBestSessionStreak(0);
    setTimeLeft(45);
    setFinished(false);
    setRunning(true);
    setFeedback(null);
    setPuzzle(generateEquationPuzzle());
  };

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setRunning(false);
          setFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (!finished) return;
    if (bestSessionStreak >= 6) {
      soundEngine.play('victory');
    } else {
      soundEngine.play('gong');
    }
    if (bestSessionStreak > 0) {
      onUpdateChallengeStats(
        (curr) => ({
          equationBestStreak: Math.max(
            curr.equationBestStreak,
            bestSessionStreak,
          ),
        }),
        bestSessionStreak * 2,
      );
    }
  }, [finished, bestSessionStreak, onUpdateChallengeStats]);

  const handleChooseOp = (op: CifrasOperator) => {
    if (!running) return;
    const check = evaluateCifrasOperation(puzzle.a, op, puzzle.b);
    if (check.ok && check.result === puzzle.result) {
      const next = streak + 1;
      soundEngine.play('combo');
      setStreak(next);
      setBestSessionStreak((b) => Math.max(b, next));
      setFeedback(`¡Exacto! ${puzzle.a} ${formatOpSymbol(op)} ${puzzle.b} = ${puzzle.result}`);
      setPuzzle(generateEquationPuzzle());
    } else {
      soundEngine.play('error');
      setStreak(0);
      setFeedback('Operador incorrecto · Racha reiniciada');
    }
  };

  return (
    <div className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-lg font-bold text-white">
            Ecuación Oculta (45s)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Elige el operador exacto (+, −, ×, ÷) para completar cada igualdad
            lo más rápido posible.
          </p>
        </div>
        <div className="flex items-center gap-6 font-mono tabular-nums">
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Tiempo
            </div>
            <div className="text-2xl font-extrabold text-white">{timeLeft}s</div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Racha
            </div>
            <div className="text-2xl font-extrabold text-amber-400">{streak}</div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Récord
            </div>
            <div className="text-xl font-extrabold text-cyan-300">
              {Math.max(stats.equationBestStreak, bestSessionStreak)}
            </div>
          </div>
        </div>
      </div>

      {!running ? (
        <div className="py-8 flex flex-col items-center justify-center gap-4 text-center">
          {finished ? (
            <div className="text-2xl font-extrabold text-white">
              ¡Tiempo! Mejor racha de sesión: {bestSessionStreak} aciertos seguidos
            </div>
          ) : (
            <p className="text-sm text-slate-300 max-w-md">
              45 segundos de reflejos numéricos: identifica el signo perdido sin
              fallar para disparar tu racha.
            </p>
          )}
          <button
            type="button"
            onClick={startSession}
            className="inline-flex items-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm uppercase tracking-wide cursor-pointer"
          >
            <Play className="w-4 h-4" />
            <span>{finished ? 'Repetir 45s' : 'Iniciar Ecuación Oculta'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-6 py-2">
          <div className="bg-slate-950/80 border border-slate-800 rounded-2xl py-6 px-4 flex items-center justify-center gap-4 font-mono font-black text-3xl sm:text-5xl tabular-nums text-white">
            <span>{puzzle.a}</span>
            <span className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-amber-500/20 border-2 border-amber-400 text-amber-300 flex items-center justify-center">
              ?
            </span>
            <span>{puzzle.b}</span>
            <span className="text-cyan-400">=</span>
            <span className="text-emerald-300">{puzzle.result}</span>
          </div>

          <div className="grid grid-cols-4 gap-3 max-w-md mx-auto">
            {(['+', '-', '*', '/'] as const).map((op) => (
              <button
                key={op}
                type="button"
                onClick={() => handleChooseOp(op)}
                className="min-h-[60px] rounded-2xl bg-slate-800 hover:bg-cyan-500 hover:text-slate-950 border border-slate-700 font-mono font-black text-3xl text-cyan-300 transition-colors cursor-pointer"
              >
                {formatOpSymbol(op)}
              </button>
            ))}
          </div>

          {feedback && (
            <p className="text-center text-xs font-mono font-semibold text-cyan-200">
              {feedback}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

