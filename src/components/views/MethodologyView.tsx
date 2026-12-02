"use client";

import type { ReactNode } from "react";
import { useData } from "@/context/DataContext";
import { QUALITY_WEIGHTS } from "@/lib/ingest";
import { MIN_HISTORY, N_FOLDS, NUMERIC_FEATURES, RIDGE_ALPHA } from "@/lib/model";
import { DEFAULT_MONITORING } from "@/lib/monitoring";
import { EXERCISE_ROM_RANGES, FIELD_SPECS } from "@/lib/schema";
import { fmt } from "@/lib/stats";
import { Badge, Card, DataTag, PageHeader } from "../ui";

const SECTIONS = [
  ["dataset", "1. Synthetic dataset"],
  ["features", "2. Feature calculation"],
  ["algorithm", "3. Prediction algorithm"],
  ["split", "4. Train / test separation"],
  ["metrics", "5. Evaluation metrics"],
  ["trends", "6. Trend monitoring rules"],
  ["cannot", "7. What the model cannot establish"],
  ["validation", "8. Clinical validation & oversight"],
  ["architecture", "Architecture"],
  ["dictionary", "Data dictionary"],
  ["limitations", "Limitations"],
] as const;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6">
      <Card title={title}>
        <div className="space-y-3 text-sm leading-relaxed text-slate-700">{children}</div>
      </Card>
    </section>
  );
}

function Box({ title, items, tone }: { title: string; items: string[]; tone: "navy" | "teal" | "blue" | "slate" }) {
  const cls = {
    navy: "border-navy-200 bg-navy-50",
    teal: "border-teal-200 bg-teal-50",
    blue: "border-blue-200 bg-blue-50",
    slate: "border-slate-200 bg-slate-50",
  }[tone];
  return (
    <div className={`rounded-lg border p-3 ${cls}`}>
      <p className="text-sm font-semibold text-navy-900">{title}</p>
      <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </div>
  );
}

const Arrow = () => (
  <div className="flex items-center justify-center py-1 text-slate-400 lg:py-0" aria-hidden>
    <span className="lg:hidden">↓</span>
    <span className="hidden lg:inline">→</span>
  </div>
);

export function MethodologyView() {
  const { model, active } = useData();
  return (
    <>
      <PageHeader
        title="Methodology"
        subtitle="How the data were created, how every number in this application is calculated, how the model was evaluated, and what none of it can establish."
      />
      <div className="grid gap-6 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="Methodology sections" className="lg:sticky lg:top-4 lg:self-start">
          <ul className="flex flex-wrap gap-1 text-sm lg:flex-col">
            {SECTIONS.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="block rounded-md px-2 py-1 text-slate-600 hover:bg-white hover:text-navy-900">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 space-y-6">
          <Section id="dataset" title="1. How the synthetic dataset was created">
            <p>
              <code>scripts/generate_dataset.py</code> (NumPy, fixed seed) generates 24 fictional participants (RP-001 … RP-024) with 8–14 sessions each (250 rows
              including injected defects). Each participant follows one exercise programme and is assigned a hidden trajectory pattern: steady gain, plateau,
              gain-then-decline, fluctuating, or gradual decline. The pattern is <strong>not</strong> stored in the data; the analytics have to find structure from
              observable fields alone.
            </p>
            <p>
              A latent &ldquo;movement ability&rdquo; value a(t) ∈ [0, 1] evolves per session with Gaussian noise. Observable fields are linear functions of a(t)
              and a simulated fatigue rating plus noise, then clipped to their documented ranges. For example: completion ≈ 35 + 60·a − (fatigue − 3) + ε;
              consistency ≈ 45 + 45·a − 2·(fatigue − 3) + ε; variability ≈ 4 + 0.35·(100 − consistency) + ε. Session intervals are 2–7 days, with occasional 14–21
              day gaps. Six defects are deliberately injected (2 missing values, 1 duplicate session, 1 out-of-range value, 1 inconsistent participant ID, 1
              impossible date) so that the data-quality module has real issues to detect.
            </p>
            <p>
              These relationships were chosen to look plausible for a software demonstration. They are not derived from clinical studies and do not encode any
              validated clinical knowledge.
            </p>
          </Section>

          <Section id="features" title="2. How features are calculated">
            <p>
              <strong>Session-level metrics</strong> (Dashboard, Participants) are means over the sessions that match the filters; missing or invalid values are
              skipped. <strong>Progress trend</strong> is the ordinary-least-squares slope of completion against session number with a 95% confidence interval
              (Student t). A direction is reported only when the interval excludes zero and ≥4 sessions exist.
            </p>
            <p>
              <strong>Model features</strong> for predicting session t+1 use sessions 1…t only:
            </p>
            <ul className="list-disc pl-5">
              {NUMERIC_FEATURES.map((f) => (
                <li key={f.key}>
                  <code>{f.key}</code>: {f.label}
                </li>
              ))}
              <li>Exercise type, one-hot encoded (alphabetical, first category dropped).</li>
            </ul>
            <p>
              Range of motion is expressed as a percentage of the exercise&apos;s documented range so that, for example, wrist (0–90°) and shoulder (0–180°)
              values are comparable.
            </p>
          </Section>

          <Section id="algorithm" title="3. Prediction algorithm">
            <p>
              Ridge regression (linear regression with an L2 penalty, α = {RIDGE_ALPHA}) after mean imputation and standardisation. It was chosen because it is
              transparent (one coefficient per feature), stable with correlated inputs and small samples, fast enough to re-train in the browser on uploaded data,
              and easy to reproduce. The browser implementation solves (ZᵀZ + αI)β = Zᵀ(y − ȳ) exactly; unit tests confirm it matches scikit-learn&apos;s{" "}
              <code>SimpleImputer → StandardScaler → Ridge</code> pipeline (<code>scripts/train_reference_model.py</code>) to six decimal places.
            </p>
            <p>
              More flexible models (gradient boosting, recurrent networks) were deliberately not used: with ~175 training examples they would add variance and
              opacity without a reliable way to show they generalise.
            </p>
          </Section>

          <Section id="split" title="4. How training and testing are separated">
            <ul className="list-disc pl-5">
              <li>
                <strong>No temporal leakage:</strong> each example is built from sessions 1…t and labelled with session t+1. Future sessions are never used as
                inputs. Examples start once {MIN_HISTORY} sessions exist.
              </li>
              <li>
                <strong>No participant leakage:</strong> participants are sorted by ID and assigned to {N_FOLDS} folds (index mod {N_FOLDS}). Fold {N_FOLDS} is the
                hold-out test set, so test participants are completely unseen during training.
              </li>
              <li>
                <strong>Pre-processing fitted on training rows only:</strong> imputation means and scaling statistics come from training data.
              </li>
              <li>
                <strong>Grouped cross-validation:</strong> the model is also re-fitted {N_FOLDS} times, each time holding out one participant fold, to show how much
                the error varies and to produce honest out-of-fold predictions for every participant.
              </li>
            </ul>
          </Section>

          <Section id="metrics" title="5. Evaluation metrics">
            <p>
              <strong>MAE</strong> (mean absolute error, in completion points) is the headline metric because it is easy to interpret. <strong>RMSE</strong>{" "}
              penalises large errors more. <strong>R²</strong> is the share of variance in next-session completion explained on unseen participants. The model is
              always compared with two naive baselines: &ldquo;next = current session&rdquo; and &ldquo;next = mean of last 3&rdquo;. A model that cannot beat these
              should not be used, and the app says so when that happens.
            </p>
            {model?.status === "ok" && model.test && (
              <p className="rounded-lg bg-slate-50 p-3">
                Current {active === "sample" ? "sample" : "uploaded"} dataset: hold-out MAE {fmt(model.test.mae, 2)} vs persistence baseline{" "}
                {fmt(model.baselinePersistence?.mae, 2)}; R² {fmt(model.test.r2, 3)}; {N_FOLDS}-fold grouped CV MAE {fmt(model.cvMaeMean, 2)} ± {fmt(model.cvMaeSd, 2)}.
                A modest R² is expected: the synthetic data contain deliberate session-to-session noise that no model should be able to predict.
              </p>
            )}
            <p>
              The forecast interval is the 10th–90th percentile of out-of-fold residuals added to the point estimate (an empirical ~80% interval). It assumes
              future errors resemble past errors and is not a calibrated guarantee.
            </p>
          </Section>

          <Section id="trends" title="6. How unusual trends are identified">
            <p>Each rule compares a participant only with their own earlier sessions. Default settings (adjustable on the Trend Monitoring page):</p>
            <ul className="list-disc pl-5">
              <li>
                Consecutive completion decreases: last {DEFAULT_MONITORING.consecutiveDeclines} changes all negative, total ≥ {DEFAULT_MONITORING.minDeclinePoints}{" "}
                points.
              </li>
              <li>
                Consistency decrease, variability increase, range-of-motion change: mean of the last {DEFAULT_MONITORING.recentWindow} sessions vs mean of earlier
                sessions; flagged when the difference ≥ max(fixed floor, 1 SD of earlier sessions).
              </li>
              <li>
                Missing sessions: gap ≥ {DEFAULT_MONITORING.gapDays} days and ≥ 2× the participant&apos;s median interval, or no session in the final{" "}
                {DEFAULT_MONITORING.gapDays} days of the selected data.
              </li>
              <li>Unusual change: latest value with |z| ≥ {DEFAULT_MONITORING.zThreshold} vs the participant&apos;s earlier sessions.</li>
            </ul>
            <p>
              Each observation shows the numbers that triggered it and the rule it met. Wording is limited to statements such as &ldquo;Performance trend requires
              review&rdquo; or &ldquo;Additional observation may be useful&rdquo;. The thresholds are heuristics chosen for demonstration and are not clinical
              thresholds.
            </p>
          </Section>

          <Section id="cannot" title="7. What the model cannot establish">
            <ul className="list-disc pl-5">
              <li>Whether a person will recover, or how far, or when.</li>
              <li>Any diagnosis, severity, or clinical status.</li>
              <li>Which therapy, dose or exercise should be prescribed or changed.</li>
              <li>Causal effects. Coefficients describe associations within synthetic data.</li>
              <li>Performance on real people, devices, or care settings. Nothing here has been validated on real data.</li>
            </ul>
          </Section>

          <Section id="validation" title="8. Why clinical validation and clinician oversight are necessary">
            <p>
              Before any real-world use, an approach like this would need validated measurement devices and definitions, representative real-world data collected
              under appropriate ethics approval and consent, prospective evaluation against clinically meaningful outcomes, subgroup and fairness analysis,
              calibration and drift monitoring, privacy and security controls, and applicable regulatory review. Outputs would always be interpreted by qualified
              clinicians alongside information the data cannot capture (pain, goals, comorbidities, context). This demonstration includes none of those
              safeguards and is intended only to illustrate analytical techniques.
            </p>
          </Section>

          <Section id="architecture" title="Technical architecture">
            <div className="grid items-stretch gap-2 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
              <Box tone="slate" title="Offline (Python)" items={["generate_dataset.py → sample CSV", "train_reference_model.py → reference_model.json", "NumPy · pandas · scikit-learn"]} />
              <Arrow />
              <Box tone="navy" title="Data input (browser)" items={["Sample CSV (static asset)", "or user CSV via File API", "PapaParse → schema validation"]} />
              <Arrow />
              <Box tone="blue" title="Quality & cleaning" items={["Missing / duplicate / range / date / ID checks", "Weighted quality score", "Cleaned Session[]"]} />
              <Arrow />
              <Box tone="teal" title="Analytics engine (TypeScript)" items={["Filters & aggregates", "OLS trends + 95% CI", "Rule-based monitor", "Ridge model + grouped CV"]} />
            </div>
            <div className="mt-2 grid gap-2 lg:grid-cols-3">
              <Box tone="slate" title="UI" items={["Next.js App Router · React · TypeScript", "Tailwind CSS · Recharts · Lucide"]} />
              <Box tone="slate" title="State" items={["React context: active dataset, filters, rule settings", "Memoised recomputation on change"]} />
              <Box tone="slate" title="Delivery" items={["Static pages on Vercel", "No backend, no external APIs, no keys", "CSV exports generated client-side"]} />
            </div>
            <p className="text-xs text-slate-500">
              The Python scripts run offline. Their reference outputs are checked against the TypeScript implementation by the Vitest suite (<code>npm test</code>).
            </p>
          </Section>

          <Section id="dictionary" title="Data dictionary">
            <div className="relative -mx-5 overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="border-y border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Field</th>
                    <th className="px-3 py-2 font-medium">Label</th>
                    <th className="px-3 py-2 font-medium">Unit / range</th>
                    <th className="px-3 py-2 font-medium">Origin</th>
                    <th className="px-3 py-2 font-medium">Definition</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {FIELD_SPECS.map((f) => (
                    <tr key={f.key}>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{f.key}</td>
                      <td className="px-3 py-2">{f.label}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-600">{f.min !== undefined ? `${f.min}–${f.max} ${f.unit ?? ""}` : "—"}</td>
                      <td className="px-3 py-2">
                        <Badge tone={f.origin.startsWith("Simulated") ? "blue" : "slate"}>{f.origin}</Badge>
                      </td>
                      <td className="px-3 py-2 text-slate-600">{f.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="font-medium text-slate-800">Documented range-of-motion ranges by exercise</p>
            <ul className="grid gap-1 sm:grid-cols-2">
              {Object.entries(EXERCISE_ROM_RANGES).map(([k, [lo, hi]]) => (
                <li key={k}>
                  {k}: {lo}–{hi}°
                </li>
              ))}
              <li>Other exercise types: 0–180°</li>
            </ul>
            <p className="font-medium text-slate-800">Data categories used throughout the interface</p>
            <ul className="space-y-1.5">
              <li>
                <DataTag kind="measured" />: values in the session records (synthetic in the sample).
              </li>
              <li>
                <DataTag kind="calculated" />: derived by documented calculations (means, slopes, quality score, metrics).
              </li>
              <li>
                <DataTag kind="predicted" />: model outputs (forecasts, out-of-fold predictions).
              </li>
              <li>
                <DataTag kind="human" />: information supplied by the user (uploaded files, rule settings, filters).
              </li>
            </ul>
            <p>
              Data-quality score weights: completeness {QUALITY_WEIGHTS.completeness}, validity {QUALITY_WEIGHTS.validity}, uniqueness {QUALITY_WEIGHTS.uniqueness},
              consistency {QUALITY_WEIGHTS.consistency}.
            </p>
          </Section>

          <Section id="limitations" title="Limitations">
            <ul className="list-disc pl-5">
              <li>Synthetic data with simple, mostly linear relationships, so real movement data would be noisier, non-linear, and device-dependent.</li>
              <li>Small sample: 24 participants and ~6 hold-out participants make metrics indicative only. Fold-to-fold variation is reported for this reason.</li>
              <li>One target (next-session completion). Multi-step forecasts and other outcomes are not modelled.</li>
              <li>Trend rules use fixed heuristics and can produce false positives (noise) and false negatives (slow change).</li>
              <li>The deterministic fold assignment (sorted ID mod 4) is reproducible but not randomised; a different split could give different metrics.</li>
              <li>Uploaded data are analysed in the browser only and are lost on page reload; nothing is stored.</li>
              <li>Exercise-specific range-of-motion limits are demonstration validity bounds, not anatomical or clinical norms.</li>
            </ul>
          </Section>
        </div>
      </div>
    </>
  );
}
