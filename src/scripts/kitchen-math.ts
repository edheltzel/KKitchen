const fractions: Record<string, number> = { '¼': 1/4, '½': 1/2, '¾': 3/4, '⅓': 1/3, '⅔': 2/3, '⅛': 1/8, '⅜': 3/8, '⅝': 5/8, '⅞': 7/8 };
const amount = /(?:\d+(?:\s*|-))?[¼½¾⅓⅔⅛⅜⅝⅞]|(?:\d+(?:\s+|-))?\d+\/\d+|\d*\.\d+|\d+/;
const range = `(${amount.source})(?:(\\s*(?:[-–]|to)\\s*)(${amount.source}))?`;
const quantities = new RegExp(range, 'gi');
const measure = /^\s*(?:g|kg|mg|ml|l|fl\s*oz|oz|lbs?|grams?|kilograms?|ounces?|pounds?|cups?|tbsps?|tsps?|tablespoons?|teaspoons?|pints?|quarts?|liters?|litres?)\b/i;
const packageName = /^(?:(?:large|small|medium)\s+)?(?:cans?|tins?|jars?|packages?|pkgs?|packets?|packs?|bags?|box(?:es)?|bottles?|cartons?|containers?|tubs?)\b/i;
const singleItem = /^(?:(?:large|small|medium)\s+)?(?:block|stick|head|envelope)\b/i;
const preparation = /\b(?:cut|diced|sliced|divided)\s+(?:in(?:to)?\s+)?(?:about\s+)?$/i;
const pieceCount = /^\s*(?:pieces?|slices?|parts?|chunks?|wedges?|cubes?)\b/i;
const alternativeCount = new RegExp(`^\\s+or\\s+${range}${pieceCount.source.slice(1)}`, 'i');
const previousCount = new RegExp(`${range}\\s+or\\s*$`, 'i');

function quantityValue(text: string) {
  const glyph = fractions[text.at(-1)!];
  let value = Number(text);
  if (glyph) value = Number(text.slice(0, -1).replace(/-$/, '')) + glyph;
  else if (text.includes('/')) {
    const [denominator, numerator, whole = 0] = text.split(/[\s/-]+/).reverse().map(Number);
    value = whole + numerator / denominator;
  }
  return value;
}

function multiply(text: string, ratio: number) {
  const scaled = quantityValue(text) * ratio;
  if (!Number.isFinite(scaled) || scaled <= 0) return null;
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
  const unchanged = `${line} (not adjusted)`;
  let result = '';
  let end = 0;
  for (const match of line.matchAll(quantities)) {
    const [original, first, separator, last] = match;
    const before = line.slice(end, match.index);
    const after = line.slice(match.index + original.length);
    const unit = after.match(measure)?.[0];
    if (!end) {
      if (/^-inch\b/i.test(after)) return line;
      if (before.trim() || (!unit && /^\S/.test(after))) return unchanged;
    } else if (/^\s*%/.test(after) ||
      (/^\d{2}\/\d{1,2}$/.test(original) && original.split('/').map(Number).reduce((a, b) => a + b) === 100)) {
      continue;
    } else if ((preparation.test(before) && (pieceCount.test(after) || alternativeCount.test(after))) ||
      (pieceCount.test(after) && previousCount.test(before) && preparation.test(before.replace(previousCount, '')))) {
      continue;
    } else if (/(?:\bplus|\band|\bor|\+)\s*$/i.test(before)) {
      if (!unit) return unchanged;
    } else if (/^[-\s]+inch(?:es)?\b/i.test(after) &&
      (!before.trim() || (/^-inch\b/i.test(after) && !/[,;:&+]|\b(?:with|and|or|plus)\b/i.test(before)) ||
        /\bin(?:to)?\s+(?:about\s+)?$/i.test(before) || preparation.test(before) ||
        /\(\s*$/.test(before) || /^[-\s]+inch(?:es)?[-\s]+(?:thick|wide|long|deep)\b/i.test(after))) {
      continue;
    } else if (/\(\s*$/.test(before)) {
      if (!unit) return unchanged;
      const closing = after.slice(unit.length).match(/^\s*\)\s*/);
      if (!closing) return unchanged;
      if (!measure.test(before) && !/^\s*scoops?\s+of\b/i.test(before)) {
        const prefix = before.trim().slice(0, -1).trim();
        const suffix = after.slice(unit.length + closing[0].length);
        const single = line.slice(0, end).trim() === '1';
        if (!prefix && /^\w/.test(suffix)) continue;
        if (packageName.exec(prefix)?.[0] === prefix || (single && singleItem.exec(prefix)?.[0] === prefix)) continue;
        if (/^(?:large|small|medium)?$/i.test(prefix) && (packageName.test(suffix) || (single && singleItem.test(suffix)))) continue;
        return unchanged;
      }
    } else if (/\bdivided into\s*$/i.test(before)) {
      if (!unit) return unchanged;
    } else {
      return unchanged;
    }
    const low = multiply(first, ratio);
    const high = last ? multiply(last, ratio) : '';
    if (!low || high === null) return unchanged;
    result += before + low + (separator ?? '') + high;
    end = match.index + original.length;
  }
  return end ? result + line.slice(end) : line;
}

export function stepTimers(text: string): number[] {
  const seconds = new Set<number>();
  const times = new RegExp(`(?<![\\w./])${range}\\s*(hours?|hrs?|h|minutes?|mins?|seconds?|secs?)\\b`, 'gi');
  for (const match of text.matchAll(times)) {
    const unit = match[4][0].toLowerCase();
    for (const value of [match[1], match[3]]) {
      if (!value) continue;
      const duration = Math.round(quantityValue(value) * (unit === 'h' ? 3600 : unit === 'm' ? 60 : 1));
      if (duration > 0 && duration <= 86400) seconds.add(duration);
    }
  }
  return [...seconds];
}
