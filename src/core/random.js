export function createRandom(seed) {
  let state = (Number(seed) >>> 0) || 1;
  return {
    next() {
      state += 0x6D2B79F5;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    },
    getState() { return state >>> 0; }
  };
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function mean(values) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function quantile(values, q) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * clamp(q, 0, 1);
  const lower = Math.floor(at);
  const fraction = at - lower;
  return sorted[lower] * (1 - fraction) + (sorted[Math.min(lower + 1, sorted.length - 1)] || 0) * fraction;
}
