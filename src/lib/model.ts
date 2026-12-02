/**
 * Transparent next-session prediction model.
 *
 * Target: movement completion (%) of a participant's NEXT session.
 * Inputs: only information available at or before the current session
 *         (lagged values, rolling means, recent slope, exercise type).
 * Model:  mean imputation -> standardisation -> ridge regression (closed form),
 *         mirroring scikit-learn's SimpleImputer + StandardScaler + Ridge so the
 *         Python reference (scripts/train_reference_model.py) can be checked
 *         for parity.
 * Split:  by participant (no participant appears in both train and test) and
 *         every example uses only past sessions, so there is no temporal leakage.
 */
import { groupByParticipant } from "./analytics";
import { type Session, romRangeFor } from "./schema";
import { isNum, linearFit, mean, mulberry32, nums, quantile, sd } from "./stats";

export const RIDGE_ALPHA = 1.0;
export const MIN_HISTORY = 3; // sessions required before a prediction is made
export const N_FOLDS = 4;

export const NUMERIC_FEATURES = [
  { key: "completion_last", label: "Completion, current session (%)" },
  { key: "completion_mean3", label: "Completion, mean of last 3 sessions (%)" },
  { key: "completion_slope5", label: "Completion slope, last ≤5 sessions (pts/session)" },
  { key: "rom_pct_of_range", label: "Range of motion, % of documented range" },
  { key: "consistency_last", label: "Consistency score, current session" },
  { key: "variability_last", label: "Movement variability, current session" },
  { key: "accuracy_last", label: "Exercise accuracy, current session" },
  { key: "duration_last", label: "Session duration, current session (min)" },
  { key: "reps_last", label: "Repetition count, current session" },
  { key: "fatigue_last", label: "Fatigue indicator, current session" },
  { key: "days_since_prev", label: "Days since previous session" },
  { key: "session_number", label: "Session number" },
] as const;

export interface Example {
  participantId: string;
  exerciseType: string;
  fromSessionId: string; // last session whose data is used
  targetSessionId: string | null; // null for forecasts
  targetDate: string | null;
  sessionNumber: number; // 1-based index of the target session
  x: (number | null)[]; // numeric features only
  y: number | null;
}

/** Build lagged feature rows. Row t uses sessions[0..t] only and targets sessions[t+1]. */
export function buildExamples(sessions: Session[]): { examples: Example[]; forecasts: Example[] } {
  const examples: Example[] = [];
  const forecasts: Example[] = [];
  for (const [pid, list] of groupByParticipant(sessions)) {
    for (let t = MIN_HISTORY - 1; t < list.length; t++) {
      const cur = list[t];
      const hist = list.slice(0, t + 1);
      const compHist = hist.map((s) => s.completion);
      const last5 = hist.slice(-5);
      const xs: number[] = [];
      const ys: number[] = [];
      last5.forEach((s, i) => {
        if (isNum(s.completion)) {
          xs.push(i);
          ys.push(s.completion);
        }
      });
      const fit = xs.length >= 2 ? linearFit(xs, ys) : null;
      const [lo, hi] = romRangeFor(cur.exerciseType);
      const x: (number | null)[] = [
        cur.completion,
        mean(nums(compHist.slice(-3))),
        fit ? fit.slope : null,
        isNum(cur.rom) ? ((cur.rom - lo) / (hi - lo)) * 100 : null,
        cur.consistency,
        cur.variability,
        cur.accuracy,
        cur.durationMin,
        cur.reps,
        cur.fatigue,
        t > 0 ? cur.day - list[t - 1].day : null,
        t + 2,
      ];
      const next = list[t + 1];
      const ex: Example = {
        participantId: pid,
        exerciseType: cur.exerciseType,
        fromSessionId: cur.sessionId,
        targetSessionId: next ? next.sessionId : null,
        targetDate: next ? next.date : null,
        sessionNumber: t + 2,
        x,
        y: next ? next.completion : null,
      };
      if (next) {
        if (isNum(next.completion)) examples.push(ex);
      } else forecasts.push(ex);
    }
  }
  return { examples, forecasts };
}

// ---------- linear algebra ----------

function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    const d = M[c][c];
    if (Math.abs(d) < 1e-12) continue;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / d;
      if (f === 0) continue;
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => (Math.abs(row[i]) < 1e-12 ? 0 : row[n] / row[i]));
}

export interface FittedModel {
  featureNames: string[];
  exerciseCategories: string[]; // one-hot categories after dropping the first
  imputeMeans: number[];
  scaleMeans: number[];
  scaleStds: number[];
  coef: number[]; // on standardised features
  intercept: number;
}

/** Numeric features + one-hot exercise type (alphabetical, first category dropped). */
function designRow(ex: Example, categories: string[]): (number | null)[] {
  return [...ex.x, ...categories.map((c) => (ex.exerciseType === c ? 1 : 0))];
}

export function fitRidge(train: Example[], allCategories: string[], alpha = RIDGE_ALPHA): FittedModel {
  const cats = allCategories.slice(1);
  const raw = train.map((e) => designRow(e, cats));
  const p = raw[0].length;
  const imputeMeans = Array.from({ length: p }, (_, j) => mean(nums(raw.map((r) => r[j]))) ?? 0);
  const X = raw.map((r) => r.map((v, j) => (isNum(v) ? v : imputeMeans[j])));
  const n = X.length;
  const scaleMeans = Array.from({ length: p }, (_, j) => X.reduce((s, r) => s + r[j], 0) / n);
  const scaleStds = Array.from({ length: p }, (_, j) => {
    const v = X.reduce((s, r) => s + (r[j] - scaleMeans[j]) ** 2, 0) / n;
    return v > 0 ? Math.sqrt(v) : 1;
  });
  const Z = X.map((r) => r.map((v, j) => (v - scaleMeans[j]) / scaleStds[j]));
  const y = train.map((e) => e.y as number);
  const yMean = y.reduce((a, b) => a + b, 0) / n;
  const A = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => (i === j ? alpha : 0)));
  const b = new Array(p).fill(0);
  for (let r = 0; r < n; r++) {
    const z = Z[r];
    const yc = y[r] - yMean;
    for (let i = 0; i < p; i++) {
      b[i] += z[i] * yc;
      for (let j = i; j < p; j++) A[i][j] += z[i] * z[j];
    }
  }
  for (let i = 0; i < p; i++) for (let j = 0; j < i; j++) A[i][j] = A[j][i];
  const coef = solve(A, b);
  return {
    featureNames: [...NUMERIC_FEATURES.map((f) => f.label), ...cats.map((c) => `Exercise type: ${c}`)],
    exerciseCategories: cats,
    imputeMeans,
    scaleMeans,
    scaleStds,
    coef,
    intercept: yMean,
  };
}

export function standardise(m: FittedModel, ex: Example): number[] {
  return designRow(ex, m.exerciseCategories).map((v, j) => ((isNum(v) ? v : m.imputeMeans[j]) - m.scaleMeans[j]) / m.scaleStds[j]);
}

function predictZ(m: FittedModel, z: number[]): number {
  let s = m.intercept;
  for (let j = 0; j < z.length; j++) s += m.coef[j] * z[j];
  return s;
}

export function predict(m: FittedModel, ex: Example): number {
  return predictZ(m, standardise(m, ex));
}

// ---------- evaluation ----------

export interface Metrics {
  n: number;
  mae: number;
  rmse: number;
  r2: number | null;
}

export function metrics(actual: number[], predicted: number[]): Metrics {
  const n = actual.length;
  let ae = 0;
  let se = 0;
  for (let i = 0; i < n; i++) {
    ae += Math.abs(actual[i] - predicted[i]);
    se += (actual[i] - predicted[i]) ** 2;
  }
  const m = actual.reduce((a, b) => a + b, 0) / n;
  const sst = actual.reduce((s, a) => s + (a - m) ** 2, 0);
  return { n, mae: ae / n, rmse: Math.sqrt(se / n), r2: sst > 0 ? 1 - se / sst : null };
}

/** Deterministic participant fold assignment: sorted participant index mod N_FOLDS. */
export function participantFolds(participants: string[]): Map<string, number> {
  return new Map([...participants].sort().map((p, i) => [p, i % N_FOLDS]));
}

export const TEST_FOLD = N_FOLDS - 1;

export interface Prediction {
  participantId: string;
  targetSessionId: string;
  targetDate: string;
  sessionNumber: number;
  actual: number;
  predicted: number;
  persistence: number | null;
}

export interface Forecast {
  participantId: string;
  fromSessionId: string;
  sessionNumber: number;
  predicted: number;
  lower: number;
  upper: number;
}

export interface Importance {
  feature: string;
  coefficient: number; // standardised coefficient (final model)
  permutationMaeIncrease: number | null; // on held-out participants
}

export interface ModelResult {
  status: "ok" | "insufficient";
  reason?: string;
  nExamples: number;
  trainParticipants: string[];
  testParticipants: string[];
  nTrain: number;
  nTest: number;
  train: Metrics | null;
  test: Metrics | null;
  baselinePersistence: Metrics | null;
  baselineMean3: Metrics | null;
  cvFoldMae: number[];
  cvMaeMean: number | null;
  cvMaeSd: number | null;
  interval80: [number, number] | null; // empirical residual quantiles (actual - predicted) from out-of-fold predictions
  testPredictions: Prediction[];
  oofPredictions: Prediction[];
  forecasts: Map<string, Forecast>;
  importances: Importance[];
  finalModel: FittedModel | null;
  reliability: string[];
}

function toPrediction(ex: Example, predicted: number): Prediction {
  return {
    participantId: ex.participantId,
    targetSessionId: ex.targetSessionId!,
    targetDate: ex.targetDate!,
    sessionNumber: ex.sessionNumber,
    actual: ex.y as number,
    predicted,
    persistence: ex.x[0],
  };
}

const clamp = (v: number) => Math.max(0, Math.min(100, v));

export function trainAndEvaluate(sessions: Session[]): ModelResult {
  const { examples, forecasts } = buildExamples(sessions);
  const participants = [...new Set(sessions.map((s) => s.participantId))].sort();
  const categories = [...new Set(sessions.map((s) => s.exerciseType))].sort();
  const empty: ModelResult = {
    status: "insufficient",
    nExamples: examples.length,
    trainParticipants: [],
    testParticipants: [],
    nTrain: 0,
    nTest: 0,
    train: null,
    test: null,
    baselinePersistence: null,
    baselineMean3: null,
    cvFoldMae: [],
    cvMaeMean: null,
    cvMaeSd: null,
    interval80: null,
    testPredictions: [],
    oofPredictions: [],
    forecasts: new Map(),
    importances: [],
    finalModel: null,
    reliability: [],
  };
  const exParticipants = new Set(examples.map((e) => e.participantId));
  if (exParticipants.size < N_FOLDS || examples.length < 20) {
    return {
      ...empty,
      reason: `A participant-level evaluation needs at least ${N_FOLDS} participants with ≥${MIN_HISTORY + 1} sessions and ≥20 prediction examples; the active data has ${exParticipants.size} such participants and ${examples.length} examples. No performance metrics are shown to avoid misleading results.`,
    };
  }

  const folds = participantFolds(participants);
  const fold = (e: Example) => folds.get(e.participantId)!;

  // Hold-out evaluation.
  const train = examples.filter((e) => fold(e) !== TEST_FOLD);
  const test = examples.filter((e) => fold(e) === TEST_FOLD);
  const evalModel = fitRidge(train, categories);
  const trainPred = train.map((e) => predict(evalModel, e));
  const testPred = test.map((e) => predict(evalModel, e));
  const yTest = test.map((e) => e.y as number);

  const persistence = test.filter((e) => isNum(e.x[0]));
  const mean3 = test.filter((e) => isNum(e.x[1]));

  // Grouped cross-validation (out-of-fold predictions for every example).
  const oof: Prediction[] = [];
  const cvFoldMae: number[] = [];
  for (let k = 0; k < N_FOLDS; k++) {
    const tr = examples.filter((e) => fold(e) !== k);
    const te = examples.filter((e) => fold(e) === k);
    if (te.length === 0 || tr.length === 0) continue;
    const m = fitRidge(tr, categories);
    const preds = te.map((e) => predict(m, e));
    cvFoldMae.push(metrics(te.map((e) => e.y as number), preds).mae);
    te.forEach((e, i) => oof.push(toPrediction(e, preds[i])));
  }
  const residuals = oof.map((p) => p.actual - p.predicted);
  const q10 = quantile(residuals, 0.1);
  const q90 = quantile(residuals, 0.9);

  // Final model on all examples for forecasting.
  const finalModel = fitRidge(examples, categories);

  // Permutation importance on held-out participants (exercise one-hot columns permuted as a group).
  const Ztest = test.map((e) => standardise(evalModel, e));
  const baseMae = metrics(yTest, testPred).mae;
  const rng = mulberry32(42);
  const nNum = NUMERIC_FEATURES.length;
  const groups: number[][] = NUMERIC_FEATURES.map((_, j) => [j]);
  const catCols = evalModel.exerciseCategories.map((_, j) => nNum + j);
  if (catCols.length) groups.push(catCols);
  const permInc: number[] = groups.map((cols) => {
    let total = 0;
    const reps = 10;
    for (let r = 0; r < reps; r++) {
      const idx = Ztest.map((_, i) => i);
      for (let i = idx.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [idx[i], idx[j]] = [idx[j], idx[i]];
      }
      const preds = Ztest.map((z, i) => {
        const zz = [...z];
        for (const c of cols) zz[c] = Ztest[idx[i]][c];
        return predictZ(evalModel, zz);
      });
      total += metrics(yTest, preds).mae - baseMae;
    }
    return total / reps;
  });

  const importances: Importance[] = NUMERIC_FEATURES.map((f, j) => ({
    feature: f.label,
    coefficient: finalModel.coef[j],
    permutationMaeIncrease: permInc[j],
  }));
  finalModel.exerciseCategories.forEach((c, j) =>
    importances.push({
      feature: `Exercise type: ${c}`,
      coefficient: finalModel.coef[nNum + j],
      permutationMaeIncrease: catCols.length ? permInc[permInc.length - 1] : null,
    }),
  );

  const forecastMap = new Map<string, Forecast>();
  for (const f of forecasts) {
    const p = predict(finalModel, f);
    forecastMap.set(f.participantId, {
      participantId: f.participantId,
      fromSessionId: f.fromSessionId,
      sessionNumber: f.sessionNumber,
      predicted: clamp(p),
      lower: clamp(p + (q10 ?? 0)),
      upper: clamp(p + (q90 ?? 0)),
    });
  }

  const testMetrics = metrics(yTest, testPred);
  const persistenceMetrics = persistence.length
    ? metrics(
        persistence.map((e) => e.y as number),
        persistence.map((e) => e.x[0] as number),
      )
    : null;
  const mean3Metrics = mean3.length
    ? metrics(
        mean3.map((e) => e.y as number),
        mean3.map((e) => e.x[1] as number),
      )
    : null;

  const trainParticipants = participants.filter((p) => folds.get(p) !== TEST_FOLD && exParticipants.has(p));
  const testParticipants = participants.filter((p) => folds.get(p) === TEST_FOLD && exParticipants.has(p));

  const reliability: string[] = [];
  if (testParticipants.length < 8)
    reliability.push(
      `The hold-out set contains only ${testParticipants.length} participants (${test.length} predictions). Metrics are indicative and could change substantially with different participants.`,
    );
  const cvMean = mean(cvFoldMae);
  const cvSd = sd(cvFoldMae);
  if (cvMean !== null && cvSd !== null && cvSd / cvMean > 0.2)
    reliability.push(`MAE varies noticeably across cross-validation folds (SD ${cvSd.toFixed(2)} vs mean ${cvMean.toFixed(2)}), indicating sensitivity to which participants are held out.`);
  if (persistenceMetrics && testMetrics.mae >= persistenceMetrics.mae)
    reliability.push(
      "On the hold-out participants the model does not outperform the naive 'same as current session' baseline. Its predictions should not be preferred over that simple rule.",
    );
  else if (persistenceMetrics)
    reliability.push(
      `The model's hold-out MAE is ${(((persistenceMetrics.mae - testMetrics.mae) / persistenceMetrics.mae) * 100).toFixed(0)}% lower than the naive 'same as current session' baseline.`,
    );
  reliability.push("All data are synthetic; performance on synthetic data says nothing about performance on real patients.");

  return {
    status: "ok",
    nExamples: examples.length,
    trainParticipants,
    testParticipants,
    nTrain: train.length,
    nTest: test.length,
    train: metrics(
      train.map((e) => e.y as number),
      trainPred,
    ),
    test: testMetrics,
    baselinePersistence: persistenceMetrics,
    baselineMean3: mean3Metrics,
    cvFoldMae,
    cvMaeMean: cvMean,
    cvMaeSd: cvSd,
    interval80: q10 !== null && q90 !== null ? [q10, q90] : null,
    testPredictions: test.map((e, i) => toPrediction(e, testPred[i])),
    oofPredictions: oof,
    forecasts: forecastMap,
    importances,
    finalModel,
    reliability,
  };
}
