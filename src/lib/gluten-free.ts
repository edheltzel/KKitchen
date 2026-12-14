import type { ExampleRecipe } from '../data/examples.ts';

const PHRASE = /gluten[ -]?(?:free|friendly)|(?:sin|sans) gluten|no gluten(?![ -]?(?:free|friendly))|c(?:oe|e)liacs?[ -](?:safe|friendly|approved)|(?:safe|suitable|ok|okay|good|fine) for (?:\S+ ){0,2}c(?:oe|e)liacs?\b|apt[oa]s? para (?:los )?celiacos?/giu;
const INITIALS = /(?<![\p{L}\p{N}])GF(?![\p{L}\p{N}])/gu;
const DENIAL = /\b(?:no|not|non|never|without|isn't|aren't|wasn't|weren't|doesn't|don't|can't|cannot)[ -]+(?:[^\s,;]+[ -]+)?$/i;
const OPTION_BEFORE = /(?:\buse|\busing|\bswap(?: in| for)?|\bsubstitut\w*|\breplace|\binstead|\boptional|\b(?:can|could|may|might) be(?: made)?|\bmake (?:it|this|them)|\bto make(?: it| this| them)?|\bor)[:,]?\s+(?:\S+\s+){0,2}$/i;
const OPTION_AFTER = /^\s*\(?(?:option|options|optional|version|variation|alternative|substitut)/i;

const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'");

const segments = (text: string): string[] => normalize(text).split(/\n|(?<=[.!?;])\s+/).map((s) => s.trim()).filter(Boolean);

const offers = (segment: string, start: number, end: number): boolean =>
  DENIAL.test(segment.slice(0, start)) || OPTION_BEFORE.test(segment.slice(0, start)) || OPTION_AFTER.test(segment.slice(end));

export const saysGlutenFree = (text: string): boolean =>
  segments(text).some((segment) =>
    [...segment.matchAll(PHRASE), ...segment.matchAll(INITIALS)].some((m) => !offers(segment, m.index, m.index + m[0].length)),
  );

const linkWords = (source?: string): string => {
  if (!source || !URL.canParse(source)) return '';
  const { pathname } = new URL(source);
  try {
    return decodeURIComponent(pathname).replace(/[/_+-]+/g, ' ');
  } catch {
    return pathname.replace(/[/_+-]+/g, ' ');
  }
};

type Searched = Pick<ExampleRecipe, 'name' | 'groups' | 'steps' | 'glutenFreePerSource'> & Partial<Pick<ExampleRecipe, 'source' | 'notes'>>;

/** Read time only: nothing here is stored, so editing the words away drops the match. */
export const isGlutenFree = (recipe: Searched): boolean =>
  recipe.glutenFreePerSource === true ||
  [recipe.name, linkWords(recipe.source), ...(recipe.groups ?? []).flatMap((g) => g.items.map((i) => i.text)), ...(recipe.notes ?? []), ...recipe.steps.map((s) => s.text)].some(saysGlutenFree);
