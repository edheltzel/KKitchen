// A textarea drops one leading line feed from its source. The extra feed is not stored.
export const textareaSource = (notes: string): string => (notes.startsWith('\n') ? `\n${notes}` : notes);

export interface RecipeArticleEntry {
  id: string;
  edit: {
    'data-emdash-ref'?: string;
    title?: { 'data-emdash-ref'?: string };
  };
  data: {
    title?: string;
    notes?: string;
    kitchen_id?: string;
    payload?: {
      groups?: { title?: string; items: { id: string; text: string }[] }[];
      steps?: { text: string }[];
      meal?: string;
      serves?: number;
      minutes?: number;
    };
    photo_inventory?: { key?: string | null; migrated?: boolean };
  };
}

const esc = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);

const attr = (name: string, value: string | undefined): string =>
  value ? ` ${name}="${esc(value)}"` : '';

export const renderRecipeArticle = (entry: RecipeArticleEntry): string => {
  const data = entry.data;
  const payload = data.payload ?? {};
  const photo = data.photo_inventory;
  const notes = data.notes ?? '';
  const title = data.title ?? '';
  const titleRef = entry.edit.title?.['data-emdash-ref'];
  const editing = typeof titleRef === 'string';
  const picture = photo?.migrated && photo.key
    ? `<img src="/${esc(photo.key)}" alt="">`
    : `<p class="letter-tile" data-letter-tile>${esc(title.charAt(0) || '?')}</p>`;
  const notesSection = !editing && notes.trim().length > 0
    ? `<section><h2>Notes</h2><p data-notes style="white-space: pre-wrap">${esc(notes)}</p></section>`
    : '';
  const form = editing
    ? `<form data-notes-editor><label for="pilot-notes">Notes</label><textarea id="pilot-notes" name="notes" rows="6">${esc(textareaSource(notes))}</textarea><button type="submit">Save notes draft</button><p data-notes-status></p></form>`
    : '';
  const groups = (payload.groups ?? []).map((group) => {
    const heading = group.title ? `<h3>${esc(group.title)}</h3>` : '';
    const items = group.items.map((item) => `<li data-ingredient-id="${esc(item.id)}">${esc(item.text)}</li>`).join('');
    return `<div>${heading}<ol>${items}</ol></div>`;
  }).join('');
  const steps = (payload.steps ?? []).map((step) => `<li>${esc(step.text)}</li>`).join('');
  return `<article${attr('data-kitchen-id', data.kitchen_id)}${attr('data-entry-id', entry.id)}${attr('data-emdash-ref', editing ? entry.edit['data-emdash-ref'] : undefined)}><h1${attr('data-emdash-ref', editing ? titleRef : undefined)}>${esc(title)}</h1>${picture}<p>${esc(String(payload.minutes ?? ''))} min · serves ${esc(String(payload.serves ?? ''))} · ${esc(payload.meal ?? '')}</p>${notesSection}${form}<section><h2>Ingredients</h2>${groups}</section><section><h2>Steps</h2><ol>${steps}</ol></section></article>`;
};
