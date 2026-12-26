// The recipe page: Back link, ratings and Plan (the same controllers as the Recipes grid), and the ingredient ticks.
import { backAction } from './back-link';
import { createSession } from './browse-state';
import { checklist } from './checklist';
import { mountPlanSheet } from './plan-ui';
import { mountRatings } from './ratings-ui';
import { mountUndoSlot } from './undo-mount';
import { pageSession } from './phone-storage';
import { mountNotebook } from './notebook';
import { servingSize } from './cooking-tools';

const $ = <T extends HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;
const article = $('#recipe');
const recipeId = article.dataset.id!;

const session = createSession(pageSession());
const back = $<HTMLAnchorElement>('#back');
const from = document.referrer ? new URL(document.referrer) : null;
const favorites = from?.origin === location.origin && from.pathname === '/favorites/';
back.setAttribute('href', favorites ? '/favorites/' : session.recipesHref());
if (favorites) back.querySelector('span')!.textContent = 'Favorites';
back.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if ((favorites && history.length > 1) || backAction({ referrer: document.referrer, origin: location.origin, historyLength: history.length }) === 'history') {
    event.preventDefault();
    history.back();
  }
});

const slot = mountUndoSlot({ bar: $('#undo-bar'), stack: $('#bottom-stack'), text: $('#undo-text'), button: $('#undo-button') });
const { controller: ratings } = mountRatings({ root: article, cards: [article], slot, inlinePicker: document.getElementById('me-inline')! });
const catalog: { id: string; name: string }[] = JSON.parse($('#catalog').textContent ?? '[]');
mountPlanSheet({ cards: [article], names: new Map(catalog.map((r) => [r.id, r.name])), slot });
void ratings.init();

const boxes = [...document.querySelectorAll<HTMLInputElement>('input[data-item]')];
mountNotebook(recipeId);
servingSize(article, boxes);
const start = document.querySelector<HTMLAnchorElement>('#start-cooking');
if (start) {
  const resume = $<HTMLAnchorElement>('#resume');
  const key = `kk:step:${document.documentElement.dataset.person}:${recipeId}`;
  const storage = pageSession();
  const update = () => {
    const step = Number(storage.getItem(key));
    resume.hidden = !(step > 0 && step <= Number(article.dataset.steps));
    if (resume.hidden) resume.removeAttribute('href');
    else resume.href = `${start.pathname}#step-${step}`;
    resume.textContent = resume.hidden ? '' : `Resume step ${step}`;
    start.firstChild!.textContent = resume.hidden ? 'Start cooking ' : 'Start over ';
    start.classList.toggle('btn-outline', !resume.hidden);
  };
  start.addEventListener('click', () => storage.removeItem(key));
  update();
  addEventListener('pageshow', update);
}
const ticks = checklist(recipeId, boxes, slot);
const reset = $<HTMLButtonElement>('#reset-ticks');
function renderTicks(): void {
  const { checked, unavailable } = ticks.view();
  for (const box of boxes) box.checked = checked.has(box.dataset.item!);
  reset.disabled = checked.size === 0;
  $('#ticks-unavailable').hidden = !unavailable;
}
reset.addEventListener('click', () => ticks.reset());
ticks.subscribe(renderTicks);
addEventListener('pageshow', (event) => {
  if (event.persisted) void ratings.refresh();
});
ticks.init();
