// The recipe creation form owns /recipe/new/ even when a saved recipe has the ID new.
export const recipeHref = (id: string, saved = false): string =>
  `/recipe/${saved || id === 'new' ? 'saved/' : ''}${id}/`;

export const fallbackTitle = (source: string): string => {
  const suffix = new URL(source).pathname.split('/').filter(Boolean).pop()?.slice(-12);
  return [sourceLabel(source), suffix].filter(Boolean).join(' \u00b7 ');
};

export const sourceLabel = (source: string): string => {
  const host = new URL(source).hostname.replace(/^www\./, '');
  if (/(^|\.)instagram\.com$/.test(host)) return 'Instagram';
  if (/(^|\.)tiktok\.com$/.test(host)) return 'TikTok';
  return host;
};
