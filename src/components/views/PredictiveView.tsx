"use client";

import { useMemo } from "react";
import { Download } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  ErrorBar,
  Legend,
  Line,
  ReferenceLine,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { useData } from "@/context/DataContext";
import reference from "@/data/reference_model.json";
import { applyFilters } from "@/lib/analytics";
import { downloadCsv } from "@/lib/export";
import { MIN_HISTORY, N_FOLDS, NUMERIC_FEATURES, RIDGE_ALPHA, type Metrics } from "@/lib/model";
import { fmt } from "@/lib/stats";
import { C, ChartBox, axisProps, fmtTooltip } from "../charts";
import { Badge, Button, Card, DataGate, Field, Notice, PageHeader, StatCard, inputClass } from "../ui";

export function PredictiveView() {
  return (
    <>
      <PageHeader
        title="Predictive analytics"
        subtitle="A transparent regression model that estimates the movement completion of a participant's next session from their own history. Re-trained in your browser on whichever dataset is active."
      />
      <DataGate>
        <PredictiveBody />
      </DataGate>
    </>
  );
}

function MetricRow({ name, m, note }: { name: string; m: Metrics | null; note?: string }) {
  return (
    <tr>
      <td className="px-3 py-2 text-slate-700">
        {name}
        {note && <span className="block text-xs text-slate-400">{note}</span>}
      </td>
      <td className="px-3 py-2 text-right tabular-nums">{m?.n ?? "—"}</td>
      <td className="px-3 py-2 text-right tabular-nums">{fmt(m?.mae, 2)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{fmt(m?.rmse, 2)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{fmt(m?.r2, 3)}</td>
    </tr>
  );
}

function PredictiveBody() {
  const { model, dataset, active, participants, selectedParticipant, setSelectedParticipant } = useData();
  const pid = selectedParticipant;

  const participantSeries = useMemo(() => {
    if (!model || !dataset || !pid) return [];
    const list = applyFilters(dataset.sessions, { from: "", to: "", exercise: "all", participant: pid });
    const oof = new Map(model.oofPredictions.filter((p) => p.participantId === pid).map((p) => [p.targetSessionId, p.predicted]));
    const rows: Record<string, number | string | null | number[]>[] = list.map((s, i) => ({
      n: i + 1,
      label: `#${i + 1} · ${s.date}`,
      actual: s.completion,
      predicted: oof.get(s.sessionId) ?? null,
      forecast: null,
    }));
    const f = model.forecasts.get(pid);
    if (f) {
      rows.push({
        n: list.length + 1,
        label: `#${list.length + 1} · next session (forecast)`,
        actual: null,
        predicted: null,
        forecast: f.predicted,
        forecastErr: [f.predicted - f.lower, f.upper - f.predicted],
      });
    }
    return rows;
  }, [model, dataset, pid]);

  if (!model) return null;

  if (model.status === "insufficient") {
    return (
      <Notice tone="warning" title="Not enough data for a reliable evaluation">
        <p>{model.reason}</p>
        <p>Switch to the synthetic sample dataset or upload a file with more participants and sessions.</p>
      </Notice>
    );
  }

  const test = model.test!;
  const base = model.baselinePersistence;
  const importance = [...model.importances].sort((a, b) => Math.abs(b.coefficient) - Math.abs(a.coefficient));
  const perm = model.importances
    .filter((i, idx, arr) => !i.feature.startsWith("Exercise type") || arr.findIndex((x) => x.feature.startsWith("Exercise type")) === idx)
    .map((i) => ({ feature: i.feature.startsWith("Exercise type") ? "Exercise type (all categories)" : i.feature, value: i.permutationMaeIncrease ?? 0 }))
    .sort((a, b) => b.value - a.value);
  const scatter = model.testPredictions.map((p) => ({ actual: p.actual, predicted: p.predicted, id: p.targetSessionId }));
  const forecast = pid ? model.forecasts.get(pid) : undefined;
  const isSample = active === "sample";

  return (
    <>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Hold-out MAE" value={`${fmt(test.mae, 2)} pts`} hint={`${test.n} predictions, ${model.testParticipants.length} unseen participants`} tag="calculated" />
        <StatCard label="Naive baseline MAE" value={`${fmt(base?.mae, 2)} pts`} hint="'next = current session'" tag="calculated" />
        <StatCard label="Hold-out R²" value={fmt(test.r2, 3)} hint="share of variance explained" tag="calculated" />
        <StatCard
          label={`${N_FOLDS}-fold grouped CV MAE`}
          value={`${fmt(model.cvMaeMean, 2)} ± ${fmt(model.cvMaeSd, 2)}`}
          hint="mean ± SD across participant folds"
          tag="calculated"
        />
      </div>

      <div className="mb-6 space-y-2">
        {model.reliability.map((r) => (
          <Notice key={r} tone={r.includes("does not outperform") || r.includes("only") ? "warning" : "neutral"}>
            {r}
          </Notice>
        ))}
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3" title="Participant forecast" description="Actual completion, out-of-fold predictions, and a next-session estimate with an 80% empirical interval." tag="predicted">
          <div className="mb-3 flex flex-wrap items-end gap-3">
            <Field label="Participant" htmlFor="pr-p" className="w-44">
              <select id="pr-p" className={inputClass} value={pid ?? ""} onChange={(e) => setSelectedParticipant(e.target.value)}>
                {participants.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </Field>
            {forecast ? (
              <p className="text-sm text-slate-700">
                Estimated next-session completion: <strong>{fmt(forecast.predicted)}%</strong>{" "}
                <span className="text-slate-500">
                  (80% interval {fmt(forecast.lower)}–{fmt(forecast.upper)}%)
                </span>
                {model.testParticipants.includes(pid!) ? <Badge tone="violet">hold-out participant</Badge> : null}
              </p>
            ) : (
              <p className="text-sm text-slate-500">No forecast: at least {MIN_HISTORY} sessions are needed.</p>
            )}
          </div>
          <ChartBox label={`Chart of actual and predicted completion for ${pid}`} height={300}>
            <ComposedChart data={participantSeries} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="n" {...axisProps} />
              <YAxis {...axisProps} domain={[0, 100]} />
              <Tooltip
                formatter={(v, name) => (Array.isArray(v) ? null : [fmtTooltip(v), name])}
                labelFormatter={(_, p) => (p?.[0]?.payload as { label?: string } | undefined)?.label ?? ""}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line isAnimationActive={false} dataKey="actual" name="Actual completion %" stroke={C.teal} strokeWidth={2} connectNulls />
              <Line isAnimationActive={false} dataKey="predicted" name="Out-of-fold prediction" stroke={C.violet} strokeDasharray="5 4" dot={{ r: 3 }} connectNulls />
              <Line dataKey="forecast" name="Next-session forecast" stroke={C.violet} strokeWidth={0} dot={{ r: 6, fill: C.violet }} isAnimationActive={false}>
                <ErrorBar dataKey="forecastErr" width={8} strokeWidth={2} stroke={C.violet} direction="y" />
              </Line>
            </ComposedChart>
          </ChartBox>
          <p className="mt-2 text-xs text-slate-500">
            Out-of-fold predictions come from models that never saw this participant during training (grouped cross-validation), so they show honest
            one-step-ahead accuracy. The forecast uses the final model fitted on all participants. The interval is the 10th–90th percentile of out-of-fold
            residuals; it is an empirical approximation, not a guarantee.
          </p>
        </Card>
        <Card className="lg:col-span-2" title="Predicted vs actual (hold-out participants)" tag="predicted">
          <ChartBox label="Scatter plot of predicted versus actual completion for hold-out participants" height={300}>
            <ScatterChart margin={{ top: 5, right: 10, left: -10, bottom: 10 }}>
              <CartesianGrid stroke={C.grid} />
              <XAxis type="number" dataKey="actual" name="Actual" {...axisProps} domain={[20, 100]} label={{ value: "Actual %", position: "insideBottom", offset: -5, fontSize: 12 }} />
              <YAxis type="number" dataKey="predicted" name="Predicted" {...axisProps} domain={[20, 100]} />
              <ZAxis range={[40, 40]} />
              <Tooltip formatter={fmtTooltip} cursor={{ strokeDasharray: "3 3" }} />
              <ReferenceLine
                segment={[
                  { x: 20, y: 20 },
                  { x: 100, y: 100 },
                ]}
                stroke={C.slate}
                strokeDasharray="4 4"
              />
              <Scatter isAnimationActive={false} data={scatter} fill={C.violet} fillOpacity={0.7} name="Hold-out predictions" />
            </ScatterChart>
          </ChartBox>
          <p className="mt-2 text-xs text-slate-500">Points on the dashed diagonal would be perfect predictions.</p>
        </Card>
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card title="Evaluation" description="Participant-level hold-out: every 4th participant (sorted by ID) is never used for training." tag="calculated">
          <div className="relative -mx-5 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="border-y border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Method</th>
                  <th className="px-3 py-2 text-right font-medium">n</th>
                  <th className="px-3 py-2 text-right font-medium">MAE</th>
                  <th className="px-3 py-2 text-right font-medium">RMSE</th>
                  <th className="px-3 py-2 text-right font-medium">R²</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <MetricRow name="Ridge regression (hold-out)" m={model.test} />
                <MetricRow name="Baseline: next = current session" m={model.baselinePersistence} note="naive persistence" />
                <MetricRow name="Baseline: next = mean of last 3" m={model.baselineMean3} />
                <MetricRow name="Ridge regression (training data)" m={model.train} note="for overfitting check only" />
              </tbody>
            </table>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <dt className="text-slate-500">Prediction examples</dt>
            <dd className="tabular-nums">{model.nExamples}</dd>
            <dt className="text-slate-500">Train / test examples</dt>
            <dd className="tabular-nums">
              {model.nTrain} / {model.nTest}
            </dd>
            <dt className="text-slate-500">Hold-out participants</dt>
            <dd className="font-mono text-xs">{model.testParticipants.join(", ")}</dd>
            <dt className="text-slate-500">CV fold MAEs</dt>
            <dd className="tabular-nums">{model.cvFoldMae.map((m) => m.toFixed(2)).join(" · ")}</dd>
          </dl>
          {isSample && (
            <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
              <strong>Reproducibility check:</strong> the Python/scikit-learn reference (<code>scripts/train_reference_model.py</code>) reports hold-out MAE{" "}
              {reference.test.mae.toFixed(4)} and R² {reference.test.r2.toFixed(4)} on this dataset; the in-browser implementation gives {test.mae.toFixed(4)} and{" "}
              {test.r2?.toFixed(4)}. Unit tests assert agreement to 6 decimal places.
            </p>
          )}
        </Card>
        <Card title="Feature influence" description="Standardised ridge coefficients of the final model: change in predicted completion (points) per +1 SD of the feature, others held fixed." tag="calculated">
          <ChartBox label="Horizontal bar chart of standardised model coefficients" height={Math.max(300, importance.length * 30)}>
            <BarChart data={importance} layout="vertical" margin={{ top: 0, right: 20, left: 10, bottom: 0 }}>
              <CartesianGrid stroke={C.grid} horizontal={false} />
              <XAxis type="number" {...axisProps} />
              <YAxis type="category" dataKey="feature" {...axisProps} interval={0} width={210} tick={{ fontSize: 11, fill: "#475569" }} />
              <Tooltip formatter={fmtTooltip} />
              <ReferenceLine x={0} stroke="#94a3b8" />
              <Bar isAnimationActive={false} dataKey="coefficient" name="Std. coefficient">
                {importance.map((i) => (
                  <Cell key={i.feature} fill={i.coefficient >= 0 ? C.teal : C.amber} />
                ))}
              </Bar>
            </BarChart>
          </ChartBox>
          <p className="mt-2 text-xs text-slate-500">
            Coefficients describe associations in this synthetic data, not causal effects. Correlated features (e.g. current completion and 3-session mean) share
            influence, so individual coefficients should be read together.
          </p>
        </Card>
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card title="Permutation importance (hold-out)" description="Increase in hold-out MAE when a feature is randomly shuffled (10 seeded repeats). Larger = the model relies on it more." tag="calculated">
          <ChartBox label="Bar chart of permutation importance" height={Math.max(280, perm.length * 30)}>
            <BarChart data={perm} layout="vertical" margin={{ top: 0, right: 20, left: 10, bottom: 0 }}>
              <CartesianGrid stroke={C.grid} horizontal={false} />
              <XAxis type="number" {...axisProps} />
              <YAxis type="category" dataKey="feature" {...axisProps} interval={0} width={210} tick={{ fontSize: 11, fill: "#475569" }} />
              <Tooltip formatter={(v) => `${fmtTooltip(v)} MAE points`} />
              <ReferenceLine x={0} stroke="#94a3b8" />
              <Bar isAnimationActive={false} dataKey="value" name="MAE increase" fill={C.blue} />
            </BarChart>
          </ChartBox>
        </Card>
        <Card title="Model specification">
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="font-medium text-slate-800">Target</dt>
              <dd className="text-slate-600">Movement completion (%) of the participant&apos;s next recorded session.</dd>
            </div>
            <div>
              <dt className="font-medium text-slate-800">Algorithm</dt>
              <dd className="text-slate-600">
                Mean imputation → standardisation → ridge regression (L2 penalty α = {RIDGE_ALPHA}), solved in closed form. Equivalent to scikit-learn{" "}
                <code>SimpleImputer + StandardScaler + Ridge</code>.
              </dd>
            </div>
            <div>
              <dt className="font-medium text-slate-800">Inputs ({NUMERIC_FEATURES.length} numeric + exercise type one-hot)</dt>
              <dd className="text-slate-600">
                <ul className="mt-1 list-disc pl-5">
                  {NUMERIC_FEATURES.map((f) => (
                    <li key={f.key}>{f.label}</li>
                  ))}
                </ul>
              </dd>
            </div>
            <div>
              <dt className="font-medium text-slate-800">Leakage controls</dt>
              <dd className="text-slate-600">
                Each example uses sessions 1…t only to predict session t+1 (from the {MIN_HISTORY}rd session on). Imputation means and scaling are fitted on training
                rows only. No participant contributes to both training and evaluation.
              </dd>
            </div>
          </dl>
          <div className="mt-4">
            <Button
              onClick={() =>
                downloadCsv("model_predictions.csv", [
                  ...model.oofPredictions.map((p) => ({
                    type: "out_of_fold",
                    participant_id: p.participantId,
                    target_session_id: p.targetSessionId,
                    target_date: p.targetDate,
                    actual_completion_pct: p.actual,
                    predicted_completion_pct: p.predicted,
                    lower_80: null,
                    upper_80: null,
                  })),
                  ...[...model.forecasts.values()].map((f) => ({
                    type: "next_session_forecast",
                    participant_id: f.participantId,
                    target_session_id: `after ${f.fromSessionId}`,
                    target_date: null,
                    actual_completion_pct: null,
                    predicted_completion_pct: f.predicted,
                    lower_80: f.lower,
                    upper_80: f.upper,
                  })),
                ])
              }
            >
              <Download className="h-4 w-4" aria-hidden /> Export predictions (CSV)
            </Button>
          </div>
        </Card>
      </div>

      <Notice tone="warning" title="What this model cannot establish">
        <p>
          It estimates a single synthetic movement score one session ahead. It cannot determine whether a person will recover, diagnose any condition, or
          recommend therapy. It has not been clinically validated, and performance on synthetic data does not transfer to real patients.
        </p>
      </Notice>
    </>
  );
}
