/**
 * Lightweight in-process metrics registry.
 *
 * WHY not full Prometheus client?
 * - College/local scope: text exposition format is enough for viva + debugging.
 * - p95 computed from a rolling latency sample (last N observations).
 *
 * Each service owns its registry instance; gateway aggregates via HTTP fan-out.
 */

export interface MetricsSnapshot {
  counters: Record<string, number>;
  gauges: Record<string, number>;
  histograms: Record<string, { count: number; sum: number; p50: number; p95: number; p99: number }>;
}

const MAX_LATENCY_SAMPLES = 1000;

export class MetricsRegistry {
  private counters = new Map<string, number>();
  private gauges = new Map<string, number>();
  private latencySamples = new Map<string, number[]>();

  increment(name: string, value = 1): void {
    this.counters.set(name, (this.counters.get(name) ?? 0) + value);
  }

  setGauge(name: string, value: number): void {
    this.gauges.set(name, value);
  }

  /** Record a latency observation in milliseconds for percentile computation. */
  observeLatency(name: string, ms: number): void {
    let samples = this.latencySamples.get(name);
    if (!samples) {
      samples = [];
      this.latencySamples.set(name, samples);
    }
    samples.push(ms);
    // Ring buffer: drop oldest when over capacity to bound memory.
    if (samples.length > MAX_LATENCY_SAMPLES) {
      samples.shift();
    }
  }

  private percentile(sorted: number[], p: number): number {
    if (sorted.length === 0) return 0;
    const idx = Math.ceil((p / 100) * sorted.length) - 1;
    return sorted[Math.max(0, idx)];
  }

  getSnapshot(): MetricsSnapshot {
    const histograms: MetricsSnapshot["histograms"] = {};
    for (const [name, samples] of this.latencySamples) {
      const sorted = [...samples].sort((a, b) => a - b);
      const sum = sorted.reduce((a, b) => a + b, 0);
      histograms[name] = {
        count: sorted.length,
        sum,
        p50: this.percentile(sorted, 50),
        p95: this.percentile(sorted, 95),
        p99: this.percentile(sorted, 99),
      };
    }

    return {
      counters: Object.fromEntries(this.counters),
      gauges: Object.fromEntries(this.gauges),
      histograms,
    };
  }

  /** Prometheus-style text exposition for scraping or curl debugging. */
  toPrometheusText(): string {
    const lines: string[] = [];
    const snap = this.getSnapshot();

    for (const [name, value] of Object.entries(snap.counters)) {
      lines.push(`# TYPE ${name} counter`);
      lines.push(`${name} ${value}`);
    }

    for (const [name, value] of Object.entries(snap.gauges)) {
      lines.push(`# TYPE ${name} gauge`);
      lines.push(`${name} ${value}`);
    }

    for (const [name, h] of Object.entries(snap.histograms)) {
      lines.push(`# TYPE ${name}_ms histogram`);
      lines.push(`${name}_ms_count ${h.count}`);
      lines.push(`${name}_ms_sum ${h.sum}`);
      lines.push(`${name}_ms_p50 ${h.p50}`);
      lines.push(`${name}_ms_p95 ${h.p95}`);
      lines.push(`${name}_ms_p99 ${h.p99}`);
    }

    return lines.join("\n") + "\n";
  }
}

/** Process-wide singleton — one registry per service process. */
export const metrics = new MetricsRegistry();
