const fractions: Record<string, number> = { '¼': 1/4, '½': 1/2, '¾': 3/4, '⅓': 1/3, '⅔': 2/3, '⅛': 1/8, '⅜': 3/8, '⅝': 5/8, '⅞': 7/8 };
const amount = /^(?:(?:\d+\s*)?[¼½¾⅓⅔⅛⅜⅝⅞]|(?:\d+\s+)?\d+\/\d+|\d*\.\d+|\d+)/;

function quantityValue(text: string) {
  const glyph = fractions[text.at(-1)!];
  let value = Number(text);
  if (glyph) value = Number(text.slice(0, -1)) + glyph;
  else if (text.includes('/')) {
    const [denominator, numerator, whole = 0] = text.split(/[\s/]+/).reverse().map(Number);
    value = whole + numerator / denominator;
  }
  return value;
}

function multiply(text: string, ratio: number) {
  const scaled = quantityValue(text) * ratio;
  if (!Number.isFinite(scaled) || scaled <= 0) return text;
  const whole = Math.floor(scaled);
  if (whole === scaled) return String(whole);
  for (let d = 2; d <= 32; d++) {
    const n = (scaled - whole) * d;
    if (Math.abs(n - Math.round(n)) < 1e-8) return `${whole ? whole + ' ' : ''}${Math.round(n)}/${d}`;
  }
  return String(Number(scaled.toPrecision(3)));
}

export function scaledIngredient(line: string, ratio: number): string {
  if (ratio === 1) return line;
  const quantity = line.match(amount)?.[0];
  if (!quantity) return line;
  let tail = line.slice(quantity.length);
  const range = tail.match(/^\s*(?:[-–]|to\b)\s*/i)?.[0];
  if (range) {
    const other = tail.slice(range.length).match(amount)?.[0];
    if (!other) return line;
    tail = range + multiply(other, ratio) + tail.slice(range.length + other.length);
  } else if (!/^(?:\s|g\b|kg\b|ml\b|oz\b|lb\b|$)/i.test(tail)) return line;
  return multiply(quantity, ratio) + tail.replace(/\(([^()]+)\)/g, (original, inside: string) => {
    const equivalent = inside.match(amount)?.[0];
    if (!equivalent) return original;
    const unit = inside.slice(equivalent.length);
    return /^\s*(?:g|kg|ml|oz|lb|grams?)$/i.test(unit) ? `(${multiply(equivalent, ratio)}${unit})` : original;
  });
}

export function stepTimers(text: string): number[] {
  const seconds = new Set<number>();
  const number = amount.source.slice(1);
  const times = new RegExp(`(?<![\\w./])(${number})(?:\\s*(?:[-–]|to)\\s*(${number}))?\\s*(hours?|hrs?|h|minutes?|mins?|seconds?|secs?)\\b`, 'gi');
  for (const match of text.matchAll(times)) {
    const unit = match[3][0].toLowerCase();
    for (const value of [match[1], match[2]]) {
      if (!value) continue;
      const duration = Math.round(quantityValue(value) * (unit === 'h' ? 3600 : unit === 'm' ? 60 : 1));
      if (duration > 0 && duration <= 86400) seconds.add(duration);
    }
  }
  return [...seconds];
}
