// The recipe creation form owns /recipe/new/ even when a saved recipe has the ID new.
export const recipeHref = (id: string, saved = false): string =>
  `/recipe/${saved || id === 'new' ? 'saved/' : ''}${id}/`;
