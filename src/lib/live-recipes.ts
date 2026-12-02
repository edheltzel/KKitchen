import { exampleRecipes, isFixture } from '../data/examples.ts';
import { listRecipeCatalog, type RecipeBucket } from './recipe-store.ts';

// Cloudflare applies _headers to static assets only.
export const liveRecipeHeaders = {
  'cache-control': 'private, no-store',
  'x-robots-tag': 'noindex, nofollow',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
};

export const recipeCatalogFor = async (bucket: RecipeBucket | undefined) => {
  if (isFixture || !bucket) return exampleRecipes.map((recipe) => ({ recipe, saved: false }));
  return (await listRecipeCatalog(bucket, { skipUnreadable: true })).filter(({ recipe }) => recipe.approved === true);
};

export const recipesFor = async (bucket: RecipeBucket | undefined) =>
  (await recipeCatalogFor(bucket)).map(({ recipe }) => recipe);
