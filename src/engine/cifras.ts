export type CifrasOperator = '+' | '-' | '*' | '/';
export type CpuDifficulty = 'aprendiz' | 'concursante' | 'maestro';

export interface CifrasStep {
  a: number;
  op: CifrasOperator;
  b: number;
  result: number;
  text: string;
}

export interface CifrasSolution {
  bestValue: number;
  diff: number;
  exact: boolean;
  steps: CifrasStep[];
  expression: string;
  alternativesCount: number;
}

export const LARGE_NUMBERS = [25, 50, 75, 100];
export const SMALL_DECK = [
  1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10,
];

export function formatOpSymbol(op: CifrasOperator): string {
  switch (op) {
    case '+':
      return '+';
    case '-':
      return '−';
    case '*':
      return '×';
    case '/':
      return '÷';
  }
}

export function createSeededRng(seedStr: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 1831565813;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateCifrasRound(
  options: {
    largeCount?: number;
    expertRange?: boolean;
    minTarget?: number;
    maxTarget?: number;
  } = {},
  rng: () => number = Math.random,
): { target: number; numbers: number[] } {
  const minTarget = options.minTarget ?? 101;
  const maxTarget = options.maxTarget ?? (options.expertRange ? 1999 : 999);
  const target = Math.floor(rng() * (maxTarget - minTarget + 1)) + minTarget;

  const bigs = [...LARGE_NUMBERS];
  const smalls = [...SMALL_DECK];
  const shuffle = (arr: number[]) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  };
  shuffle(bigs);
  shuffle(smalls);

  const requestedLarge =
    options.largeCount !== undefined && options.largeCount >= 0
      ? Math.min(4, options.largeCount)
      : Math.floor(rng() * 3) + 1;

  const chosen: number[] = [];
  for (let i = 0; i < requestedLarge; i++) {
    chosen.push(bigs[i]);
  }
  while (chosen.length < 6) {
    const nextSmall = smalls.pop();
    if (nextSmall !== undefined) {
      chosen.push(nextSmall);
    }
  }
  shuffle(chosen);

  return { target, numbers: chosen };
}

export function evaluateCifrasOperation(
  a: number,
  op: CifrasOperator,
  b: number,
): { ok: true; result: number } | { ok: false; reason: string } {
  if (op === '+') {
    return { ok: true, result: a + b };
  }
  if (op === '*') {
    return { ok: true, result: a * b };
  }
  if (op === '-') {
    if (a <= b) {
      return {
        ok: false,
        reason: 'La resta debe dar un resultado positivo mayor que cero.',
      };
    }
    return { ok: true, result: a - b };
  }
  if (op === '/') {
    if (b === 0) {
      return { ok: false, reason: 'No se puede dividir entre cero.' };
    }
    if (a % b !== 0) {
      return {
        ok: false,
        reason: `${a} ÷ ${b} no es una división entera exacta.`,
      };
    }
    return { ok: true, result: a / b };
  }
  return { ok: false, reason: 'Operación desconocida.' };
}

export function scoreCifrasDifference(diff: number): {
  points: number;
  label: string;
} {
  if (diff === 0) {
    return { points: 10, label: '¡Cifra exacta!' };
  }
  if (diff <= 5) {
    return { points: 7, label: `Aproximación a ${diff}` };
  }
  if (diff <= 10) {
    return { points: 5, label: `Aproximación a ${diff}` };
  }
  return { points: 0, label: `A ${diff} del objetivo` };
}

interface SolverNode {
  val: number;
  expr: string;
  steps: CifrasStep[];
}

export function solveCifras(
  inputNumbers: number[],
  target: number,
): CifrasSolution {
  let bestDiff = Infinity;
  let bestValue = inputNumbers[0] ?? 0;
  let bestSteps: CifrasStep[] = [];
  let bestExpr = String(bestValue);
  let exactPathsFound = 0;
  let nodesVisited = 0;
  const MAX_NODES = 120_000;
  const visitedStates = new Set<string>();

  const initialNodes: SolverNode[] = inputNumbers.map((n) => ({
    val: n,
    expr: String(n),
    steps: [],
  }));

  for (const node of initialNodes) {
    const diff = Math.abs(node.val - target);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestValue = node.val;
      bestSteps = [];
      bestExpr = node.expr;
    }
    if (diff === 0) {
      exactPathsFound = 1;
      return {
        bestValue,
        diff: 0,
        exact: true,
        steps: [],
        expression: bestExpr,
        alternativesCount: 1,
      };
    }
  }

  function dfs(nodes: SolverNode[]): void {
    nodesVisited++;
    if (nodesVisited > MAX_NODES) return;

    if (nodes.length >= 2 && nodes.length <= 5) {
      const key = nodes
        .map((n) => n.val)
        .sort((x, y) => x - y)
        .join(',');
      if (visitedStates.has(key) && bestDiff === 0) return;
      if (visitedStates.has(key) && nodes.length <= 4) return;
      if (visitedStates.size < 65_000) visitedStates.add(key);
    }

    const len = nodes.length;
    if (len <= 1) return;

    for (let i = 0; i < len; i++) {
      for (let j = i + 1; j < len; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const rest: SolverNode[] = [];
        for (let k = 0; k < len; k++) {
          if (k !== i && k !== j) rest.push(nodes[k]);
        }

        const candidates: {
          val: number;
          op: CifrasOperator;
          left: SolverNode;
          right: SolverNode;
        }[] = [];

        const [addL, addR] = a.val >= b.val ? [a, b] : [b, a];
        candidates.push({
          val: addL.val + addR.val,
          op: '+',
          left: addL,
          right: addR,
        });

        if (a.val > b.val) {
          candidates.push({
            val: a.val - b.val,
            op: '-',
            left: a,
            right: b,
          });
        } else if (b.val > a.val) {
          candidates.push({
            val: b.val - a.val,
            op: '-',
            left: b,
            right: a,
          });
        }

        if (a.val !== 1 && b.val !== 1) {
          const [mulL, mulR] = a.val >= b.val ? [a, b] : [b, a];
          candidates.push({
            val: mulL.val * mulR.val,
            op: '*',
            left: mulL,
            right: mulR,
          });
        }

        if (b.val > 1 && a.val % b.val === 0) {
          candidates.push({
            val: a.val / b.val,
            op: '/',
            left: a,
            right: b,
          });
        } else if (a.val > 1 && b.val % a.val === 0) {
          candidates.push({
            val: b.val / a.val,
            op: '/',
            left: b,
            right: a,
          });
        }

        for (const cand of candidates) {
          const stepText = `${cand.left.val} ${formatOpSymbol(cand.op)} ${cand.right.val} = ${cand.val}`;
          const newStep: CifrasStep = {
            a: cand.left.val,
            op: cand.op,
            b: cand.right.val,
            result: cand.val,
            text: stepText,
          };
          const newSteps = [
            ...cand.left.steps,
            ...cand.right.steps,
            newStep,
          ];
          const newExpr =
            rest.length === 0 && Math.abs(cand.val - target) === 0
              ? `${cand.left.expr} ${formatOpSymbol(cand.op)} ${cand.right.expr}`
              : `(${cand.left.expr} ${formatOpSymbol(cand.op)} ${cand.right.expr})`;
          const diff = Math.abs(cand.val - target);

          if (diff === 0) exactPathsFound++;
          if (
            diff < bestDiff ||
            (diff === bestDiff && newSteps.length < bestSteps.length)
          ) {
            bestDiff = diff;
            bestValue = cand.val;
            bestSteps = newSteps;
            bestExpr = newExpr;
          }

          if (bestDiff === 0 && exactPathsFound >= 3) return;

          if (
            rest.length > 0 &&
            (bestDiff > 0 || newSteps.length < bestSteps.length)
          ) {
            rest.push({
              val: cand.val,
              expr: newExpr,
              steps: newSteps,
            });
            dfs(rest);
            rest.pop();
          }
        }
      }
    }
  }

  dfs(initialNodes);

  return {
    bestValue,
    diff: bestDiff,
    exact: bestDiff === 0,
    steps: bestSteps,
    expression: `${bestExpr} = ${bestValue}`,
    alternativesCount: exactPathsFound,
  };
}

export function pickCpuCifrasPlay(
  numbers: number[],
  target: number,
  difficulty: CpuDifficulty,
): { value: number; points: number; steps: CifrasStep[]; diff: number } {
  const optimal = solveCifras(numbers, target);
  if (difficulty === 'maestro') {
    const { points } = scoreCifrasDifference(optimal.diff);
    return {
      value: optimal.bestValue,
      points,
      steps: optimal.steps,
      diff: optimal.diff,
    };
  }

  const roll = Math.random();
  if (difficulty === 'concursante') {
    if (optimal.exact && roll < 0.65) {
      return {
        value: optimal.bestValue,
        points: 10,
        steps: optimal.steps,
        diff: 0,
      };
    }
    const offset = Math.floor(Math.random() * 6) + 1;
    const approxVal =
      Math.random() > 0.5 ? target + offset : Math.max(1, target - offset);
    const diff = Math.abs(approxVal - target);
    return {
      value: approxVal,
      points: scoreCifrasDifference(diff).points,
      steps: optimal.steps.slice(0, Math.max(1, optimal.steps.length - 1)),
      diff,
    };
  }

  const offset = Math.floor(Math.random() * 14) + 3;
  const approxVal =
    Math.random() > 0.5 ? target + offset : Math.max(1, target - offset);
  const diff = Math.abs(approxVal - target);
  return {
    value: approxVal,
    points: scoreCifrasDifference(diff).points,
    steps: optimal.steps.slice(0, 2),
    diff,
  };
}
