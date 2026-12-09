// Measurement-only probe linked into the instrumented bootstrap variant.
// It captures its clock at bootstrap time and keeps bounded sample arrays.
const performanceNow = performance.now.bind(performance);
const timeline = document.timeline;
const readTimeline = () => timeline.currentTime as number | null;
const limit = 50_000;

type Series = { sum: number; count: number; samples: number[] };
const series: Record<string, Series> = Object.create(null);
const callbacks: [number | null, number][] = [];
const events: [string, number, number][] = [];

function record(name: string, value: number) {
  let entry = series[name];
  if (!entry) {
    entry = { sum: 0, count: 0, samples: [] };
    series[name] = entry;
  }
  entry.sum += value;
  entry.count++;
  if (entry.samples.length < limit) entry.samples.push(value);
}

export const probe = Object.freeze({
  t: performanceNow,
  add(name: string, start: number) {
    record(name, performanceNow() - start);
  },
  callback(start: number) {
    const value = performanceNow() - start;
    record("callback", value);
    if (callbacks.length < limit) callbacks.push([readTimeline(), value]);
  },
  count(name: string) {
    record(name, 0);
  },
  event(name: string, start: number) {
    if (events.length < limit) events.push([name, start, performanceNow()]);
  },
});

export function snapshot() {
  const copy: Record<string, Series> = Object.create(null);
  for (const name of Object.keys(series))
    copy[name] = { ...series[name], samples: [...series[name].samples] };
  return { series: copy, callbacks: [...callbacks], events: [...events] };
}

export function clear() {
  for (const name of Object.keys(series)) delete series[name];
  callbacks.length = 0;
  events.length = 0;
}
