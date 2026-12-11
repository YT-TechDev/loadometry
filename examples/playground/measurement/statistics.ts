export interface SampleStatistics {
  sampleCount: number;
  median: number | null;
  p95: number | null;
  p99: number | null;
}

export function statistics(samples: readonly number[]): SampleStatistics {
  const sampleCount = samples.length;
  if (!sampleCount) return { sampleCount, median: null, p95: null, p99: null };
  for (const sample of samples) {
    if (!Number.isFinite(sample) || sample < 0) {
      throw new RangeError("Samples must be finite nonnegative numbers");
    }
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = Math.floor(sampleCount / 2);
  const low = sorted[middle - 1];
  const high = sorted[middle];
  const midpoint = () => {
    const sum = low + high;
    return Number.isFinite(sum) ? sum / 2 : low / 2 + high / 2;
  };
  return {
    sampleCount,
    median: sampleCount % 2 ? high : midpoint(),
    p95: sorted[Math.ceil(0.95 * sampleCount) - 1],
    p99: sorted[Math.ceil(0.99 * sampleCount) - 1],
  };
}
