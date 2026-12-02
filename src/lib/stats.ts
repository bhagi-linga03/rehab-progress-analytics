/** Small, dependency-free statistics helpers. All functions ignore nothing implicitly: callers filter nulls. */

export function isNum(v: number | null | undefined): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

export function nums(values: (number | null | undefined)[]): number[] {
  return values.filter(isNum);
}

export function mean(xs: number[]): number | null {
  if (xs.length === 0) return null;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

/** Sample standard deviation (n - 1). */
export function sd(xs: number[]): number | null {
  if (xs.length < 2) return null;
  const m = mean(xs)!;
  let s = 0;
  for (const x of xs) s += (x - m) ** 2;
  return Math.sqrt(s / (xs.length - 1));
}

export function median(xs: number[]): number | null {
  return quantile(xs, 0.5);
}

/** Linear-interpolated quantile (same convention as numpy's default). */
export function quantile(xs: number[], q: number): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/** Two-sided 95% critical values of Student's t for df = 1..30; normal approximation beyond. */
const T975 = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11,
  2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
];
export function tCritical95(df: number): number {
  if (df < 1) return Infinity;
  if (df <= 30) return T975[df - 1];
  if (df <= 60) return 2.0;
  return 1.96;
}

export interface LinearFit {
  slope: number;
  intercept: number;
  n: number;
  /** Standard error of the slope (null if n < 3). */
  slopeSe: number | null;
  /** 95% confidence interval for the slope (null if n < 3). */
  ci95: [number, number] | null;
  r2: number | null;
}

/** Ordinary least squares y = a + b x. */
export function linearFit(xs: number[], ys: number[]): LinearFit | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return null;
  const mx = mean(xs.slice(0, n))!;
  const my = mean(ys.slice(0, n))!;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) ** 2;
    sxy += (xs[i] - mx) * (ys[i] - my);
    syy += (ys[i] - my) ** 2;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  let sse = 0;
  for (let i = 0; i < n; i++) sse += (ys[i] - (intercept + slope * xs[i])) ** 2;
  let slopeSe: number | null = null;
  let ci95: [number, number] | null = null;
  if (n >= 3) {
    slopeSe = Math.sqrt(sse / (n - 2) / sxx);
    const t = tCritical95(n - 2);
    ci95 = [slope - t * slopeSe, slope + t * slopeSe];
  }
  const r2 = syy > 0 ? 1 - sse / syy : null;
  return { slope, intercept, n, slopeSe, ci95, r2 };
}

/** Deterministic PRNG (mulberry32) so permutation importance is reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function round(v: number | null | undefined, digits = 1): number | null {
  if (!isNum(v)) return null;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

export function fmt(v: number | null | undefined, digits = 1, suffix = ""): string {
  if (!isNum(v)) return "—";
  return `${v.toFixed(digits)}${suffix}`;
}

export function fmtSigned(v: number | null | undefined, digits = 1, suffix = ""): string {
  if (!isNum(v)) return "—";
  const s = v.toFixed(digits);
  return `${v > 0 ? "+" : v < 0 ? "" : "±"}${s}${suffix}`;
}
