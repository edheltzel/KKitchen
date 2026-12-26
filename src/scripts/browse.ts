// Wires the Recipes page: live search, filter tray, chips, count and empty state.
// The address bar is the source of truth, so refresh and shared links restore the same results.
// All text from the address goes through textContent / value, never innerHTML.
import {
  GROUPS,
  createSession,
  activeFilterCount,
  emptyMessage,
  emptyState,
  filterRecipes,
  parseState,
  serializeState,
  toggleValue,
  type BrowseState,
  type Group,
  type Options,
  type Searchable,
} from './browse-state';
import { pageSession, phoneStorage } from './phone-storage';
import { pausedChipClass, removableChipClass } from '../lib/ui';
import { localCopy } from './import-local';
import { mountRatings, resolveSignedInPerson } from './ratings-ui';
import { mountUndoSlot } from './undo-mount';
import { mountPlanSheet } from "./plan-ui";

const $ = <T extends HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;

const input = $<HTMLInputElement>('#search-input');
const tray = $<HTMLDialogElement>('#filter-tray');
const filtersButton = $<HTMLButtonElement>('#filters-button');
const filtersCount = $('#filters-count');
const count = $('#recipe-count');
const chipsRow = $('#chips');
const empty = $('#empty');
const emptyText = $('#empty-message');
const whoNote = $('#who-note');
const whoNoteText = whoNote.textContent ?? '';

// Filter options and their labels come from the tray markup, which is built from approved data only.
const options: Options = { meal: [], time: [], diet: [], who: [], source: [] };
const labels = new Map<string, string>();
const trayChips = [...tray.querySelectorAll<HTMLButtonElement>('button[data-group]')];
for (const chip of trayChips) {
  const group = chip.dataset.group as Group;
  options[group].push(chip.dataset.value!);
  labels.set(`${group}:${chip.dataset.value}`, chip.textContent!.trim());
}

const list = (value: string | undefined) => (value ?? '').split('|').filter(Boolean);
const cards = [...document.querySelectorAll<HTMLElement>('#recipe-grid article')].map((el) => {
  const data = {
    id: el.dataset.id ?? '',
    name: el.dataset.name ?? '',
    ingredients: list(el.dataset.ingredients),
    meal: el.dataset.meal ?? '',
    minutes: Number(el.dataset.minutes),
    diet: list(el.dataset.diet),
    sourceStated: el.hasAttribute('data-source-stated'),
  } satisfies Searchable;
  return { el, data };
});

const slot = mountUndoSlot({ bar: $('#undo-bar'), stack: $('#bottom-stack'), text: $('#undo-text'), button: $('#undo-button') });
let ratingsController: ReturnType<typeof mountRatings>['controller'] | undefined;
const tonight = $<HTMLAnchorElement>('#tonight-card');
document.addEventListener('kk:tonight', (event) => {
  const recipe = cards.find(({ data }) => data.id === (event as CustomEvent<string | null>).detail);
  tonight.hidden = !recipe;
  if (recipe) {
    tonight.href = recipe.el.querySelector<HTMLAnchorElement>('.kk-card-link')!.href;
    tonight.querySelector('strong')!.textContent = recipe.data.name;
  }
});

const search = $('#search-form');
const desktop = matchMedia('(min-width: 1024px)');
function placeSearch() {
  if (desktop.matches) $('#desktop-search').append(search);
  else $('#bottom-stack').insertBefore(search, $('#undo-bar'));
}
desktop.addEventListener('change', placeSearch);
if (desktop.matches) placeSearch();

mountPlanSheet({ cards: cards.map((c) => c.el), names: new Map(cards.map((c) => [c.el.dataset.id!, c.el.dataset.name!])), slot });

let state: BrowseState = parseState(location.search, options);

const session = createSession(pageSession());
const here = () => location.pathname + serializeState(state, options);

// Remember this URL for the Recipes tab, and the scroll offset under this exact URL.
const remember = () => {
  session.saveRecipesUrl(here());
  session.saveScroll(here(), scrollY);
};
const restoreScroll = () => scrollTo(0, session.readScroll(here()));

const order = $<HTMLSelectElement>('#recipe-order');
const sortStatus = $('#sort-status');
const storage = pageSession();
let recent: Map<string, number> | undefined;
function sortCards() {
  const ratings = ratingsController?.view().ratings;
  const rank = ({ data }: typeof cards[number]) => {
    if (order.value === 'recent') return recent?.get(data.id) ?? Infinity;
    if (order.value === 'time') return data.minutes || Infinity;
    if (order.value === 'loved') {
      const votes = ratings?.[data.id];
      return -Number(votes?.ed?.value === 'loved') - Number(votes?.kristina?.value === 'loved');
    }
    return 0;
  };
  const sorted = [...cards].sort((a, b) => order.value === 'name'
    ? a.data.name.localeCompare(b.data.name) : rank(a) - rank(b));
  const grid = $('#recipe-grid');
  sorted.forEach(({ el }, i) => {
    if (grid.children[i] !== el) grid.insertBefore(el, grid.children[i]);
  });
}
async function changeOrder() {
  sortStatus.textContent = '';
  if (order.value === 'recent' && !recent) {
    sortStatus.textContent = 'Loading dates…';
    try {
      const response = await fetch('/api/recipes?order=recent');
      if (!response.ok) throw new Error('Dates unavailable');
      const ids: string[] = await response.json();
      recent = new Map(ids.map((id, i) => [id, i]));
      sortStatus.textContent = '';
    } catch {
      if (order.value !== 'recent') return;
      sortStatus.textContent = 'Could not load dates. Select Recently added to retry.';
      order.value = 'default';
    }
  }
  storage.setItem('kk:sort', order.value);
  sortCards();
}
order.addEventListener('change', changeOrder);
order.value = storage.getItem('kk:sort') ?? 'default';
if (order.value !== 'default') void changeOrder();

function render(): void {
  const view = ratingsController?.view();
  const ratingsPaused = !view?.ratings;
  const matches = new Set(filterRecipes(cards.map((c) => c.data), state, view?.ratings));
  for (const card of cards) card.el.hidden = !matches.has(card.data);
  count.textContent = matches.size === 1 ? '1 recipe' : `${matches.size} recipes`;
  $('#show-results').textContent = `Show ${count.textContent}`;
  if (order.value === 'loved') sortCards();
  empty.hidden = matches.size > 0;
  if (matches.size === 0) emptyText.textContent = emptyMessage(state);
  if (input.value !== state.q) input.value = state.q;

  for (const chip of trayChips) {
    chip.setAttribute('aria-pressed', String(state[chip.dataset.group as Group].includes(chip.dataset.value!)));
  }

  // Reuse the buttons already in the row. Typing only changes the search, so rebuilding here
    // would throw away the focused chip and the click target on every keystroke.
    const wanted = GROUPS.flatMap((group) => state[group].map((value) => ({ group, value })));
    const have = [...chipsRow.querySelectorAll<HTMLButtonElement>('button')];
    const same =
      have.length === wanted.length &&
      wanted.every((w, i) => have[i].dataset.group === w.group && have[i].dataset.value === w.value);
    if (!same) {
      chipsRow.replaceChildren();
      for (const { group, value } of wanted) {
        const chip = document.createElement('button');
        chip.type = 'button';
          chip.append(document.createTextNode(''));
        chip.dataset.group = group;
        chip.dataset.value = value;
        chip.insertAdjacentHTML(
          'beforeend',
          '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18"/></svg>',
        );
        chipsRow.append(chip);
      }
    }
    for (const chip of chipsRow.querySelectorAll<HTMLButtonElement>('button')) {
      const label = labels.get(`${chip.dataset.group}:${chip.dataset.value}`) ?? chip.dataset.value!;
      const paused = chip.dataset.group === 'who' && ratingsPaused;
      chip.className = paused ? pausedChipClass : removableChipClass;
      if (paused) chip.dataset.paused = 'true';
      else delete chip.dataset.paused;
      chip.setAttribute('aria-label', paused ? `Remove filter: ${label} (paused until ratings load)` : `Remove filter: ${label}`);
      chip.firstChild!.textContent = paused ? `${label}, paused` : label;
    }
    chipsRow.hidden = wanted.length === 0;

  const active = activeFilterCount(state);
  filtersCount.textContent = String(active);
  filtersCount.hidden = active === 0;
  filtersButton.setAttribute('aria-label', active > 0 ? `Filters, ${active} active` : 'Filters');
  whoNote.textContent = view?.unavailable
    ? 'Ratings unavailable: this filter is paused until they load.'
    : ratingsPaused ? 'This filter is paused until ratings load.' : whoNoteText;
}

// replaceState everywhere: a tap or keystroke should not add a Back step, so Back leaves Recipes.
function commit(next: BrowseState): void {
  state = next;
  history.replaceState(history.state, '', location.pathname + serializeState(state, options));
  render();
  remember();
}

input.addEventListener('input', () => commit({ ...state, q: input.value }));
filtersButton.addEventListener('click', () => {
  // Drop the keyboard first, so the sheet and its Done button are not hidden behind it on iOS.
  input.blur();
  tray.showModal();
});
tray.addEventListener('click', (event) => {
  const chip = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-group]');
  if (chip) commit(toggleValue(state, chip.dataset.group as Group, chip.dataset.value!, options));
  if ((event.target as HTMLElement).closest('#clear-filters')) commit({ ...emptyState(), q: state.q });
});
chipsRow.addEventListener('click', (event) => {
  const chip = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-group]');
  if (chip) commit(toggleValue(state, chip.dataset.group as Group, chip.dataset.value!, options));
});
$('#clear-all').addEventListener('click', () => commit(emptyState()));

// Normalise a hand-edited address once so every reload and shared link looks the same.
history.replaceState(history.state, '', location.pathname + serializeState(state, options));
render();

// Scroll: we restore it ourselves (per URL, in sessionStorage) after refresh, Back and tab switches.
history.scrollRestoration = 'manual';
let frame = 0;
addEventListener(
  'scroll',
  () => {
    if (!frame) frame = requestAnimationFrame(() => ((frame = 0), remember()));
  },
  { passive: true },
);
addEventListener('pagehide', remember);
addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  state = parseState(location.search, options);
  render();
  restoreScroll();
  if (ratingsController) void ratingsController.refresh();
  else if (history.state?.kkImportOffered) void startRatings();
});
session.saveRecipesUrl(here());
restoreScroll();

const ratingsButtons = document.querySelectorAll<HTMLButtonElement | HTMLSelectElement>('select[data-me], #recipe-grid button[data-rating]');
for (const button of ratingsButtons) button.disabled = true;
const identity = resolveSignedInPerson();

async function startRatings(): Promise<void> {
  const signedIn = await identity;
  if (ratingsController) return;
  if (signedIn && !history.state?.kkImportOffered && !pageSession().getItem('kk:import-declined') && localCopy(phoneStorage())) {
    // Replace, not assign: Back returns to wherever the person was before Recipes, not to this offer.
    history.replaceState({ ...history.state, kkImportOffered: true }, '');
    location.replace('/import/');
    return;
  }

  for (const button of ratingsButtons) button.disabled = false;
  const { controller } = mountRatings({ root: $('#recipe-grid'), cards: cards.map((c) => c.el), slot, signedIn });
  ratingsController = controller;
  controller.subscribe(render);
  // A shared "who" link only filters once ratings are in, so fix the scroll after.
  await controller.init();
  if (state.who.length > 0) restoreScroll();
}

void startRatings();
