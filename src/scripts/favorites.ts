import { isFamilyFavorite, ratingOf } from './ratings';
import { mountRatings } from './ratings-ui';
import { mountUndoSlot } from './undo-mount';
import { mountPlanSheet } from './plan-ui';
import { pageSession } from './phone-storage';

const $ = <T extends HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;
const grid = $('#recipe-grid');
const cards = [...grid.querySelectorAll<HTMLElement>('article[data-id]')];
const slot = mountUndoSlot({ bar: $('#undo-bar'), stack: $('#bottom-stack'), text: $('#undo-text'), button: $('#undo-button') });
const { controller } = mountRatings({ root: grid, cards, slot });
const tabs = [...document.querySelectorAll<HTMLButtonElement>('#lists [role="tab"]')];
const session = pageSession();
const status = $('#list-status');
const retry = $('#retry-list');
const messages = {
  family: $('#empty-message').textContent!,
  ed: 'Recipes Ed loves will appear here.',
  kristina: 'Recipes Kristina loves will appear here.',
  try: 'Open a recipe and choose Want to try to add it here for both of you.',
};
let current: keyof typeof messages = 'family';
let wanted: Set<string> | null = null;
let failed = false;
let restoring = true;

function showFavorites() {
  const { ratings, unavailable } = controller.view();
  const error = current === 'try' ? failed : unavailable;
  const ready = current === 'try' ? !!wanted : !!ratings;
  status.textContent = error ? 'Could not load this list.' : ready ? '' : 'Loading favorites…';
  status.hidden = ready && !error;
  retry.hidden = current !== 'try' || !failed;
  let shown = 0;
  for (const card of cards) {
    const id = card.dataset.id!;
    const keep = current === 'try' ? !!wanted?.has(id) : !!ratings && (current === 'family'
      ? isFamilyFavorite(ratings, id) : ratingOf(ratings, id, current) === 'loved');
    card.hidden = !keep;
    if (keep) shown++;
  }
  $('#empty').hidden = !ready || error || shown > 0;
  $('#empty-message').textContent = messages[current];
  if (ready && restoring) {
    restoring = false;
    scrollTo(0, Number(session.getItem('kk:favorite-scroll')) || 0);
  }
}

async function loadWanted() {
  failed = false;
  showFavorites();
  try {
    const response = await fetch('/api/notebook');
    if (!response.ok) throw new Error('List unavailable');
    wanted = new Set<string>(await response.json());
  } catch {
    failed = true;
  }
  showFavorites();
}

function selectList(tab: HTMLButtonElement) {
  current = tab.dataset.list as keyof typeof messages;
  session.setItem('kk:favorite-list', current);
  for (const other of tabs) {
    other.setAttribute('aria-selected', String(other === tab));
    other.tabIndex = other === tab ? 0 : -1;
  }
  grid.setAttribute('aria-labelledby', tab.id);
  if (current === 'try') void loadWanted();
  else showFavorites();
}

for (const [i, tab] of tabs.entries()) {
  tab.addEventListener('click', () => { restoring = false; selectList(tab); });
  tab.addEventListener('keydown', (event) => {
    const keys: Record<string, number> = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 };
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    const target = tabs[(keys[event.key] + tabs.length) % tabs.length];
    target.focus();
    target.click();
  });
}
retry.addEventListener('click', loadWanted);
addEventListener('pagehide', () => session.setItem('kk:favorite-scroll', String(scrollY)));
addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  void controller.refresh();
  if (current === 'try') void loadWanted();
});
controller.subscribe(showFavorites);
selectList(tabs.find(tab => tab.dataset.list === session.getItem('kk:favorite-list')) ?? tabs[0]);
void controller.init();
mountPlanSheet({ cards, names: new Map(cards.map((el) => [el.dataset.id!, el.dataset.name!])), slot });
