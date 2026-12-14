const MENTION = /\b(?:gluten[\s-]?free|gluten[\s-]?friendly|sin gluten|no gluten|celiac|coeliac)\b|\bGF\b/i;
const DENIED = /\b(?:not|non|isn't|aren't|never)[\s-]+(?:\w+[\s-]+)?(?:gluten[\s-]?free|GF)\b/i;
const OPTIONAL = /\b(?:can be|could be|may be|make (?:it|this|them)|to make|made with|for a|substitut\w*|swap|instead|optional|if you|if needed|need|want|prefer|or)\b/i;

const segments = (text: string): string[] => text.split(/\n|(?<=[.!?;])\s/).map((s) => s.trim()).filter(Boolean);

export const saysGlutenFree = (text: string): boolean =>
  segments(text).some((s) => MENTION.test(s) && !DENIED.test(s) && !OPTIONAL.test(s));
