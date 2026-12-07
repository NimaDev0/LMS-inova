/** Fixed-bucket latency histogram (ms) — mergeable, bounded memory, accurate percentiles. */
const BOUNDS = [
  1, 2, 3, 5, 7, 10, 13, 16, 20, 25, 30, 40, 50, 65, 80, 100, 125, 150, 175, 200, 250, 300, 400,
  500, 650, 800, 1000, 1250, 1500, 1750, 2000, 2500, 3000, 4000, 5000, 6500, 8000, 10000, 12500,
  15000, 20000, 30000, 60000, 120000,
];

export class Histogram {
  constructor() {
    this.counts = new Float64Array(BOUNDS.length + 1);
    this.count = 0;
    this.sum = 0;
    this.max = 0;
  }

  add(ms) {
    if (!Number.isFinite(ms) || ms < 0) return;
    this.count += 1;
    this.sum += ms;
    if (ms > this.max) this.max = ms;
    let lo = 0;
    let hi = BOUNDS.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ms <= BOUNDS[mid]) hi = mid;
      else lo = mid + 1;
    }
    this.counts[lo] += 1;
  }

  merge(other) {
    for (let i = 0; i < this.counts.length; i += 1) this.counts[i] += other.counts[i];
    this.count += other.count;
    this.sum += other.sum;
    this.max = Math.max(this.max, other.max);
  }

  /** Percentile using the bucket upper bound (conservative: never under-reports). */
  percentile(p) {
    if (this.count === 0) return null;
    const target = (p / 100) * this.count;
    let cumulative = 0;
    for (let i = 0; i < this.counts.length; i += 1) {
      cumulative += this.counts[i];
      if (cumulative >= target) {
        if (i >= BOUNDS.length) return Math.round(BOUNDS[BOUNDS.length - 1]);
        return Math.round(BOUNDS[i]);
      }
    }
    return Math.round(BOUNDS[BOUNDS.length - 1]);
  }

  summary() {
    return {
      count: this.count,
      avg: this.count ? this.sum / this.count : null,
      p50: this.percentile(50),
      p90: this.percentile(90),
      p95: this.percentile(95),
      p99: this.percentile(99),
      max: this.count ? Math.round(this.max) : null,
    };
  }
}

export function percentileOfSorted(sorted, p) {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function ratingFor(section) {
  // Measurement-based classification (thresholds fixed in section 12 of the brief).
  if (!section.count) return "no-data";
  if (section.errorRate > 0.05 || section.p95 === null) return "critical";
  if (section.p95 > 5000) return "critical";
  if (section.p95 > 2500) return "slow";
  if (section.p95 > 1000) return "needs-review";
  if (section.p95 > 300) return "acceptable";
  return "very-fast";
}
