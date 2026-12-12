import { type ChangeEvent, useMemo, useState } from 'react';
import {
  BookOpen,
  Calculator,
  CircleCheck,
  CircleX,
  GitBranch,
  Play,
  Search,
  Shuffle,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  type CifrasSolution,
  generateCifrasRound,
  solveCifras,
} from '../engine/cifras';
import {
  dictionaryEngine,
  type DictionaryStats,
  normalizeWord,
  type RackWordMatch,
} from '../engine/dictionary';
import { verifyWordViaApi, solveRackViaApi } from '../engine/letrasApi';
import { soundEngine } from '../engine/sound';
import type { SavedPuzzle } from '../engine/storage';

interface DictionaryLabProps {
  dictStats: DictionaryStats;
  onPlayCustomPuzzle?: (puzzle: SavedPuzzle) => void;
}

export function DictionaryLab({
  dictStats,
  onPlayCustomPuzzle,
}: DictionaryLabProps) {
  const [wordQuery, setWordQuery] = useState('');
  const [verifyingWord, setVerifyingWord] = useState(false);
  const [validation, setValidation] = useState<{
    word: string;
    valid: boolean;
    detail: string;
    error?: string;
  } | null>(null);

  const [rackInput, setRackInput] = useState('ESTACIONAR');
  const [solvingRack, setSolvingRack] = useState(false);
  const [rackError, setRackError] = useState<string | null>(null);
  const [rackResults, setRackResults] = useState<RackWordMatch[]>([]);
  const [selectedMatch, setSelectedMatch] = useState<RackWordMatch | null>(
    null,
  );
  const [customNums, setCustomNums] = useState('25, 50, 75, 4, 8, 3');
  const [customTarget, setCustomTarget] = useState('847');
  const [cifrasResult, setCifrasResult] = useState<CifrasSolution | null>(null);
  const [cifrasError, setCifrasError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  const [patternQuery, setPatternQuery] = useState('C?SA*');
  const [patternMinLen, setPatternMinLen] = useState(4);
  const [patternMaxLen, setPatternMaxLen] = useState(9);
  const [patternResults, setPatternResults] = useState<string[]>([]);

  const [familyInput, setFamilyInput] = useState('CANTAR');
  const [familyResults, setFamilyResults] = useState<RackWordMatch[]>([]);
  const [strictAccents, setStrictAccents] = useState(false);

  const [creatorPhase, setCreatorPhase] = useState<'cifras' | 'letras'>('cifras');
  const [creatorNums, setCreatorNums] = useState('100, 75, 50, 25, 6, 3');
  const [creatorTarget, setCreatorTarget] = useState('952');
  const [creatorLetters, setCreatorLetters] = useState('ESTACIONAR');
  const [creatorNotice, setCreatorNotice] = useState<string | null>(null);

  const handleVerifyWordApi = async (overrideWord?: string) => {
    const raw = (overrideWord ?? wordQuery).trim().toUpperCase();
    const clean = strictAccents
      ? raw.replace(/[^A-ZÑÁÉÍÓÚÜ]/g, '')
      : normalizeWord(raw).replace(/[^A-ZÑ]/g, '');
    if (!clean) return;
    setVerifyingWord(true);
    const res = await verifyWordViaApi(clean, undefined, {
      strictAccents,
    });
    setVerifyingWord(false);
    if (!res.ok) {
      soundEngine.play('error');
      setValidation({
        word: clean,
        valid: false,
        detail: res.error,
        error: res.error,
      });
      return;
    }
    soundEngine.play(res.valid ? 'wordHit' : 'error');
    setValidation({
      word: res.word,
      valid: res.valid,
      detail: res.reason,
    });
  };

  const handleSearchPattern = () => {
    soundEngine.play('tile');
    const hits = dictionaryEngine.searchByPattern(patternQuery, {
      minLen: patternMinLen,
      maxLen: patternMaxLen,
      limit: 60,
    });
    setPatternResults(hits);
  };

  const handleExploreFamily = (overrideWord?: string) => {
    const base = normalizeWord(overrideWord ?? familyInput).replace(
      /[^A-ZÑ]/g,
      '',
    );
    if (!base) return;
    soundEngine.play('tile');
    setFamilyInput(base);
    setFamilyResults(dictionaryEngine.getWordFamily(base));
  };

  const handlePickStudyWord = () => {
    const picked = dictionaryEngine.pickRandomBaseWord(5, 10);
    if (!picked) return;
    soundEngine.play('tile');
    setWordQuery(picked);
    setFamilyInput(picked);
    setFamilyResults(dictionaryEngine.getWordFamily(picked));
    void handleVerifyWordApi(picked);
  };

  const handleSolveRack = async () => {
    soundEngine.play('tile');
    setRackError(null);
    const clean = normalizeWord(rackInput)
      .replace(/[^A-ZÑ]/g, '')
      .slice(0, 10);
    setRackInput(clean);
    if (clean.length < 2) {
      setRackResults([]);
      return;
    }
    setSolvingRack(true);
    const res = await solveRackViaApi(clean.split(''));
    setSolvingRack(false);
    if (!res.ok) {
      soundEngine.play('error');
      setRackError(res.error);
      return;
    }
    setRackResults(res.bestWords);
    setSelectedMatch(res.bestWords[0] ?? null);
  };

  const handleRandomRack = async () => {
    soundEngine.play('tile');
    setRackError(null);
    const rack = dictionaryEngine.generateLetrasRack(4);
    const joined = rack.join('');
    setRackInput(joined);
    setSolvingRack(true);
    const res = await solveRackViaApi(rack);
    setSolvingRack(false);
    if (!res.ok) {
      soundEngine.play('error');
      setRackError(res.error);
      return;
    }
    setRackResults(res.bestWords);
    setSelectedMatch(res.bestWords[0] ?? null);
  };

  const handleSolveCustomCifras = () => {
    setCifrasError(null);
    const parsedNums = customNums
      .split(/[\s,;]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
    const tgt = Number(customTarget.trim());
    if (parsedNums.length < 2 || parsedNums.length > 6) {
      setCifrasError('Introduce entre 2 y 6 números enteros positivos.');
      soundEngine.play('error');
      return;
    }
    if (!Number.isInteger(tgt) || tgt <= 0 || tgt > 99999) {
      setCifrasError('El objetivo debe ser un entero positivo (1–99999).');
      soundEngine.play('error');
      return;
    }
    soundEngine.play('win');
    setCifrasResult(solveCifras(parsedNums, tgt));
  };

  const handleRandomCifras = () => {
    const { target, numbers } = generateCifrasRound({ largeCount: 2 });
    setCustomNums(numbers.join(', '));
    setCustomTarget(String(target));
    soundEngine.play('tile');
    setCifrasResult(solveCifras(numbers, target));
    setCifrasError(null);
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    dictionaryEngine.parseRawDictionaryText(text, file.name);
    setUploadNotice(`Cargado "${file.name}" correctamente.`);
    soundEngine.play('win');
  };

  const groupedRackResults = useMemo(() => {
    const groups = new Map<number, RackWordMatch[]>();
    for (const m of rackResults) {
      const list = groups.get(m.length) ?? [];
      list.push(m);
      groups.set(m.length, list);
    }
    return Array.from(groups.entries()).sort((a, b) => b[0] - a[0]);
  }, [rackResults]);

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-6">
      <div className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-cyan-400" />
            <span>Diccionario y Laboratorio de Entrenamiento</span>
          </h2>
          <p className="text-sm text-slate-400">
            Verificación oficial de palabras y resolución de atriles mediante{' '}
            <span className="text-cyan-300 font-medium">
              {dictStats.sourceName}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sm font-semibold text-slate-200 cursor-pointer whitespace-nowrap">
            <Upload className="w-4 h-4 text-cyan-400" />
            <span>Importar .txt opcional</span>
            <input
              type="file"
              accept=".txt,text/plain"
              onChange={(e) => void handleFileUpload(e)}
              className="hidden"
            />
          </label>
          {uploadNotice && (
            <span className="text-xs text-emerald-300 font-medium">
              {uploadNotice}
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-white">
                Verificador oficial (API Gemini)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Consulta al tribunal lingüístico si una palabra, plural,
                conjugación o derivada es válida en español.
              </p>
            </div>
            <button
              type="button"
              onClick={handlePickStudyWord}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Palabra al azar</span>
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleVerifyWordApi();
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                maxLength={14}
                value={wordQuery}
                onChange={(e) => setWordQuery(e.target.value)}
                placeholder="Ej: DESATADOS, LUCES, CANTARON..."
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 outline-none text-base font-mono font-bold uppercase text-white placeholder:text-slate-600 placeholder:normal-case placeholder:font-sans"
              />
            </div>
            <button
              type="submit"
              disabled={verifyingWord || wordQuery.trim().length < 2}
              className="min-h-[48px] px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-bold text-sm whitespace-nowrap cursor-pointer"
            >
              {verifyingWord ? 'Verificando…' : 'Verificar'}
            </button>
          </form>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={strictAccents}
              onChange={(e) => setStrictAccents(e.target.checked)}
              className="w-4 h-4 accent-amber-400"
            />
            <span>
              Modo estricto (exige tildes reales en español, p. ej. ÁRBOL vs ARBOL)
            </span>
          </label>

          {validation ? (
            <div
              className={`rounded-xl p-4 border flex items-start gap-3 ${
                validation.valid
                  ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-950/30 border-rose-500/40 text-rose-200'
              }`}
            >
              {validation.valid ? (
                <CircleCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <CircleX className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <div className="font-bold text-sm">
                  {validation.word} —{' '}
                  {validation.error
                    ? 'Error de verificación'
                    : validation.valid
                      ? 'Entrada válida'
                      : 'No admitida'}
                </div>
                <div className="text-xs opacity-90">{validation.detail}</div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl p-4 border border-slate-800 bg-slate-950/50 text-xs text-slate-400">
              Escribe una palabra de entre 2 y 14 letras y pulsa «Verificar»
              para consultarla con la API de Gemini.
            </div>
          )}
        </section>

        <section className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Calculator className="w-5 h-5 text-amber-400" />
                <span>Solucionador de Cifras</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Introduce hasta 6 números y un objetivo para hallar los pasos
                exactos.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRandomCifras}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5 text-amber-400" />
              <span>Azar</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-400 mb-1">
                6 Números (separados por coma)
              </label>
              <input
                type="text"
                value={customNums}
                onChange={(e) => setCustomNums(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 outline-none font-mono text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Objetivo
              </label>
              <input
                type="number"
                value={customTarget}
                onChange={(e) => setCustomTarget(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 outline-none font-mono font-bold text-sm text-amber-300 tabular-nums"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleSolveCustomCifras}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm whitespace-nowrap transition-colors cursor-pointer"
          >
            Calcular pasos óptimos
          </button>

          {cifrasError && (
            <p className="text-xs text-rose-400 font-medium">{cifrasError}</p>
          )}

          {cifrasResult && (
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between text-sm font-bold">
                <span
                  className={
                    cifrasResult.exact ? 'text-emerald-400' : 'text-amber-300'
                  }
                >
                  {cifrasResult.exact
                    ? `Solución exacta: ${cifrasResult.bestValue}`
                    : `Mejor aproximación: ${cifrasResult.bestValue} (diferencia ${cifrasResult.diff})`}
                </span>
              </div>
              {cifrasResult.steps.length > 0 ? (
                <ol className="space-y-1 font-mono text-sm text-slate-200 tabular-nums">
                  {cifrasResult.steps.map((s, idx) => (
                    <li key={idx} className="flex items-center gap-2">
                      <span className="text-slate-500 text-xs w-4">
                        {idx + 1}.
                      </span>
                      <span>{s.text}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="font-mono text-sm text-slate-300">
                  El objetivo ya figura directamente entre las fichas.
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      <section className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-white">
              Entrenador de atril y anagramas
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Introduce hasta 10 letras para descubrir todas las palabras
              válidas ordenadas por longitud.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleRandomRack()}
            disabled={solvingRack}
            className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-45 text-xs font-semibold text-cyan-200 whitespace-nowrap cursor-pointer"
          >
            <Shuffle className="w-4 h-4" />
            <span>Atril aleatorio</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            maxLength={10}
            value={rackInput}
            onChange={(e) => setRackInput(e.target.value.toUpperCase())}
            placeholder="Hasta 10 letras..."
            className="flex-1 min-h-[48px] px-4 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 outline-none font-mono font-bold text-lg tracking-widest uppercase text-white"
          />
          <button
            type="button"
            onClick={() => void handleSolveRack()}
            disabled={solvingRack}
            className="min-h-[48px] px-6 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-bold text-sm whitespace-nowrap cursor-pointer"
          >
            {solvingRack ? 'Consultando API…' : 'Buscar palabras'}
          </button>
        </div>

        {rackError && (
          <p className="text-xs text-rose-400 font-medium">{rackError}</p>
        )}

        {selectedMatch && (
          <div className="bg-slate-950/70 border border-cyan-500/30 rounded-xl px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong className="font-mono text-amber-300 text-base mr-2">
                {selectedMatch.word}
              </strong>
              <span className="text-slate-300">
                {selectedMatch.length} letras · {selectedMatch.detail}
              </span>
            </div>
          </div>
        )}

        {groupedRackResults.length > 0 && (
          <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
            {groupedRackResults.map(([len, list]) => (
              <div key={len} className="space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {len} letras · {list.length}{' '}
                  {list.length === 1 ? 'opción' : 'opciones'}
                </div>
                <div className="flex flex-wrap gap-2">
                  {list.map((m) => (
                    <button
                      key={m.word}
                      type="button"
                      onClick={() => setSelectedMatch(m)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-lg font-mono text-sm font-bold border transition-colors cursor-pointer ${
                        selectedMatch?.word === m.word
                          ? 'bg-amber-500 text-slate-950 border-amber-300'
                          : 'bg-slate-900 text-slate-100 border-slate-700 hover:border-cyan-400'
                      }`}
                    >
                      {m.word}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 flex flex-col gap-4">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Search className="w-5 h-5 text-cyan-400" />
              <span>Buscador por Patrón (? y *)</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Usa <span className="font-mono text-cyan-300">?</span> para 1
              letra libre y <span className="font-mono text-cyan-300">*</span>{' '}
              para cualquier secuencia. Pulsa un resultado para analizarlo.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="text"
              maxLength={14}
              value={patternQuery}
              onChange={(e) => setPatternQuery(e.target.value.toUpperCase())}
              placeholder="Ej: *CION o A?OR?"
              className="sm:col-span-2 min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 outline-none font-mono font-bold text-base uppercase text-white"
            />
            <select
              value={patternMinLen}
              onChange={(e) => setPatternMinLen(Number(e.target.value))}
              className="min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs font-semibold text-slate-200"
              aria-label="Longitud mínima"
            >
              {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  Mín {n} letras
                </option>
              ))}
            </select>
            <select
              value={patternMaxLen}
              onChange={(e) => setPatternMaxLen(Number(e.target.value))}
              className="min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs font-semibold text-slate-200"
              aria-label="Longitud máxima"
            >
              {[4, 5, 6, 7, 8, 9, 10].map((n) => (
                <option key={n} value={n}>
                  Máx {n} letras
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleSearchPattern}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm whitespace-nowrap cursor-pointer"
          >
            Buscar coincidencias en diccionario
          </button>

          {patternResults.length > 0 && (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              <div className="text-xs text-slate-400 font-mono tabular-nums">
                {patternResults.length} resultados mostrados
              </div>
              <div className="flex flex-wrap gap-1.5">
                {patternResults.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => {
                      setWordQuery(w);
                      handleExploreFamily(w);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-cyan-400 font-mono text-xs font-bold text-cyan-200 cursor-pointer"
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="bg-[#0F1B33] border border-slate-700/60 rounded-2xl p-5 flex flex-col gap-4">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <GitBranch className="w-5 h-5 text-emerald-400" />
              <span>Explorador de Familia Léxica</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Descubre plurales, femeninos, conjugaciones y derivados admitidos
              para cualquier lema.
            </p>
          </div>

          <div className="flex gap-2.5">
            <input
              type="text"
              maxLength={12}
              value={familyInput}
              onChange={(e) => setFamilyInput(e.target.value.toUpperCase())}
              placeholder="Ej: CANTAR, CASA, VERDE..."
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-400 outline-none font-mono font-bold text-base uppercase text-white"
            />
            <button
              type="button"
              onClick={() => handleExploreFamily()}
              className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm whitespace-nowrap cursor-pointer"
            >
              Explorar
            </button>
          </div>

          {familyResults.length > 0 ? (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              <div className="text-xs text-slate-400 font-mono tabular-nums">
                {familyResults.length} formas derivadas o flexionadas encontradas
              </div>
              <div className="divide-y divide-slate-800/80 bg-slate-950/50 border border-slate-800 rounded-xl px-3">
                {familyResults.slice(0, 45).map((item) => (
                  <div
                    key={item.word}
                    className="py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setWordQuery(item.word)}
                      className="font-mono font-bold text-emerald-300 hover:text-emerald-200 cursor-pointer"
                    >
                      {item.word}
                    </button>
                    <span className="text-slate-400 truncate">
                      {item.detail}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl p-4 border border-slate-800 bg-slate-950/50 text-xs text-slate-400">
              Introduce una palabra base y pulsa Explorar para listar toda su
              familia morfológica.
            </div>
          )}
        </section>
      </div>

      {onPlayCustomPuzzle && (
        <section className="bg-[#0F1B33] border border-amber-500/35 rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-400" />
                <span>Creador de Pruebas Personalizadas</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Diseña tu propia prueba exacta de Cifras o tu atril de 10 Letras y
                lánzala directamente al Plató para jugarla o compartir su código.
              </p>
            </div>
            <div className="flex gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setCreatorPhase('cifras')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  creatorPhase === 'cifras'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Cifras
              </button>
              <button
                type="button"
                onClick={() => setCreatorPhase('letras')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  creatorPhase === 'letras'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Letras
              </button>
            </div>
          </div>

          {creatorPhase === 'cifras' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  6 Números iniciales
                </label>
                <input
                  type="text"
                  value={creatorNums}
                  onChange={(e) => setCreatorNums(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 outline-none font-mono text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Objetivo (100–9999)
                </label>
                <input
                  type="number"
                  value={creatorTarget}
                  onChange={(e) => setCreatorTarget(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 outline-none font-mono font-bold text-sm text-amber-300 tabular-nums"
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Atril exacto de 10 letras (A–Z, Ñ)
              </label>
              <input
                type="text"
                maxLength={10}
                value={creatorLetters}
                onChange={(e) =>
                  setCreatorLetters(
                    normalizeWord(e.target.value).replace(/[^A-ZÑ]/g, ''),
                  )
                }
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 outline-none font-mono font-bold text-base uppercase tracking-widest text-white"
              />
            </div>
          )}

          {creatorNotice && (
            <p className="text-xs text-rose-300 font-medium">{creatorNotice}</p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setCreatorNotice(null);
                if (creatorPhase === 'cifras') {
                  const nums = creatorNums
                    .split(/[\s,;]+/)
                    .map((s) => Number(s.trim()))
                    .filter((n) => Number.isInteger(n) && n > 0);
                  const tgt = Number(creatorTarget.trim());
                  if (nums.length !== 6 || !Number.isInteger(tgt) || tgt < 1 || tgt > 9999) {
                    soundEngine.play('error');
                    setCreatorNotice('Introduce exactamente 6 números válidos y un objetivo entre 1 y 9999.');
                    return;
                  }
                  const sol = solveCifras(nums, tgt);
                  soundEngine.play('gong');
                  onPlayCustomPuzzle({
                    id: `custom_${Date.now()}`,
                    phase: 'cifras',
                    label: `Personalizada · Objetivo ${tgt}`,
                    target: tgt,
                    numbers: nums,
                    bestPossible: String(sol.bestValue),
                    shareCode: `C:${tgt}:${nums.join(',')}`,
                    createdAt: Date.now(),
                  });
                } else {
                  const clean = normalizeWord(creatorLetters).replace(/[^A-ZÑ]/g, '');
                  if (clean.length !== 10) {
                    soundEngine.play('error');
                    setCreatorNotice('El atril personalizado debe tener exactamente 10 letras.');
                    return;
                  }
                  const letters = clean.split('');
                  const best =
                    dictionaryEngine.findValidWordsForRack(letters, 1)[0]?.word ??
                    '-';
                  soundEngine.play('gong');
                  onPlayCustomPuzzle({
                    id: `custom_${Date.now()}`,
                    phase: 'letras',
                    label: `Personalizada · ${letters.join('')}`,
                    letters,
                    bestPossible: best,
                    shareCode: `L:${letters.join('')}`,
                    createdAt: Date.now(),
                  });
                }
              }}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>Jugar ahora en el Plató</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
