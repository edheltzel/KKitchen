// The recipe creation form owns /recipe/new/ even when a saved recipe has the ID new.
export const recipeHref = (id: string, saved = false): string =>
  `/recipe/${saved || id === 'new' ? 'saved/' : ''}${id}/`;

export const sourceLabel = (source: string): string => {
  const host = new URL(source).hostname.replace(/^www\./, '');
  if (/(^|\.)instagram\.com$/.test(host)) return 'Instagram';
  if (/(^|\.)tiktok\.com$/.test(host)) return 'TikTok';
  return host;
};
