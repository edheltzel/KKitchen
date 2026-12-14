import type { ExampleRecipe } from '../data/examples.ts';
import { fallbackTitle } from './recipe-links.ts';

// The rule: a mention counts unless a denial or a substitution wraps it. Text is normalized first (accents, spaces, hyphens, apostrophes).
const WORD = String.raw`(?<![\p{L}\p{N}])`;
const END = String.raw`(?![\p{L}\p{N}])`;
const MENTION = new RegExp(
  [
    'gluten[ -]?(?:free|friendly)',
    '(?:sin|sans) gluten(?![ -]?(?:free|friendly))',
    'no gluten(?![ -]?(?:free|friendly))',
    'c(?:oe|e)liacs?[ -](?:safe|friendly|approved)',
    '(?:safe|suitable|ok|okay|good|fine) for (?:\\S+ ){0,2}c(?:oe|e)liacs?',
    'apt[oa]s? para (?:los )?celiacos?',
  ].map((p) => `${WORD}(?:${p})${END}`).join('|'),
  'giu',
);
const INITIALS = new RegExp(`${WORD}GF${END}`, 'gu');
const NOT = String.raw`\b(?:no|not|non|never|without|cannot|can't|isn't|aren't|wasn't|weren't|doesn't|don't)`;
const DENIED_BEFORE = new RegExp(`(?:${NOT}[ -]+(?:[^\\s,;]+[ -]+){0,3}|\\bnot in the least(?: bit)? )$`, 'i');
const CONTAINS = new RegExp(`${WORD}(?:contains?|has|have|includes?)(?::[ ]*|[ ]+)(?:traces?[ ]of[ ])?(?:(?:vital[ ])?wheat[ ])?gluten(?![ -]?(?:free|friendly))${END}`, 'giu');
const NOT_A_DENIAL = /\b(?:not only|no[ -]bake)\b/gi;
const SUBSTITUTION_BEFORE = /\b(?:swap(?: in| for)?|substitut\w*|replace|instead|optional|(?:can|could|may|might) be(?: made)?|make (?:it|this|them)|to make|if you|or)[:,]?\s+(?:\S+\s+){0,2}$/i;
const OFFER_AFTER = /^\s*\(?(?:option|options|optional|version|variation|alternative|substitut)|^(?:\s+\S+){0,3}\s+(?:to make (?:it|this|them) (?:gluten|gf)|instead|in place of)\b/i;

const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\p{Pd}\u2212]/gu, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\p{Z}\u200b-\u200d\ufeff]/gu, ' ');

const segments = (text: string): string[] => normalize(text).split(/\n|(?<=[.!?;])\s+/).map((s) => s.trim()).filter(Boolean);

const wrapped = (segment: string, start: number, end: number): boolean => {
  const before = segment.slice(0, start).replace(NOT_A_DENIAL, ' ');
  return DENIED_BEFORE.test(before) || SUBSTITUTION_BEFORE.test(before) || OFFER_AFTER.test(segment.slice(end));
};

const NEGATED_VERB = /\b(?:does not|doesn't|do not|don't|never)\s+$/i;
const ALLERGEN_LIST = new RegExp(`${WORD}contains?[ ]*:[ ]*(.*)$`, 'iu');
const GLUTEN = new RegExp(`${WORD}gluten(?![ -]?(?:free|friendly))${END}`, 'iu');

export const saysContainsGluten = (text: string): boolean =>
  segments(text).some((segment) => {
    const stated = [...segment.matchAll(CONTAINS)].some((m) => !NEGATED_VERB.test(segment.slice(0, m.index)));
    const list = ALLERGEN_LIST.exec(segment);
    return stated || (!!list && !NEGATED_VERB.test(segment.slice(0, list.index)) && GLUTEN.test(list[1]));
  });

export const saysGlutenFree = (text: string): boolean =>
  segments(text).some((segment) =>
    [...segment.matchAll(MENTION), ...segment.matchAll(INITIALS)].some((m) => !wrapped(segment, m.index, m.index + m[0].length)),
  );

const linkWords = (source?: string): string => {
  if (!source || !URL.canParse(source)) return '';
  const { pathname } = new URL(source);
  const slug = pathname.split('/').filter(Boolean).pop() ?? '';
  let path = slug;
  try {
    path = decodeURIComponent(slug);
  } catch {}
  return path.replace(/[/_+-]+/g, ' ');
};

type Searched = Pick<ExampleRecipe, 'name' | 'groups' | 'steps' | 'glutenFreePerSource'> & Partial<Pick<ExampleRecipe, 'source' | 'notes' | 'titleGenerated'>>;

// Before titleGenerated existed, a link-only recipe kept the fallback title; only an absent flag falls back to comparing it.
export const generatedTitle = (recipe: Searched): boolean =>
  recipe.titleGenerated === true ||
  (recipe.titleGenerated === undefined && !!recipe.source && URL.canParse(recipe.source) && !recipe.steps.length && !recipe.groups?.some((g) => g.items.length) && recipe.name === fallbackTitle(recipe.source));

/** Read time only: nothing here is stored, so editing the words away drops the match. */
export const isGlutenFree = (recipe: Searched): boolean => {
  const texts = [
    generatedTitle(recipe) ? '' : recipe.name,
    linkWords(recipe.source),
    ...(recipe.groups ?? []).flatMap((g) => g.items.map((i) => i.text)),
    ...(recipe.notes ?? []),
    ...recipe.steps.map((s) => s.text),
  ];
  if (texts.some(saysContainsGluten)) return false;
  return recipe.glutenFreePerSource === true || texts.some(saysGlutenFree);
};
