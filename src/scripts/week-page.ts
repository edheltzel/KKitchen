// Wires the Week page: seven rows (Monday to Sunday of the phone's week), one dinner per day, Add a dinner
// sheet, Remove. Every word from data goes in through textContent, never innerHTML.
import { recipeHref } from '../lib/recipe-links';
import { mountWeek } from './week-ui';
import { createUndoBar } from './undo-bar';
import { tap } from './haptic';
import { dateKey, isValidDay, noteText, weekDays, weekRange, type Plan, type WeekDay } from './week-plan';

const $ = <T extends HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;

const sheet = $<HTMLDialogElement>('#add-sheet');
const sheetTitle = $('#add-title');
const live = $('#week-live');
const search = $<HTMLInputElement>('#dinner-search');
const noResults = $('#dinner-empty');
const recipes = new Map(
  [...sheet.querySelectorAll<HTMLButtonElement>('button[data-id]')].map((button) => [
    button.dataset.id!,
    {
      id: button.dataset.id!,
      name: button.dataset.name!,
      button,
      tile: button.querySelector<HTMLElement>('.kk-week-tile')!,
      where: button.querySelector<HTMLElement>('[data-role="where"]')!,
    },
  ]),
);
const nameOf = (id: string) => recipes.get(id)?.name ?? 'an unavailable recipe';

const asked = new URLSearchParams(location.search).get('week');
const now = new Date();
const start = isValidDay(asked) ? new Date(asked + 'T12:00:00') : now;
const days: WeekDay[] = weekDays(start);
const keys = days.map((d) => d.key);
const dayOf = (key: string) => days.find((d) => d.key === key)!;
const longOf = (key: string) => dayOf(key).long;

const rows = new Map<string, { li: HTMLElement; cell: HTMLElement }>();
const todayKey = dateKey(now);
const range = weekRange(days);
const heading = $('#week-title');
if (keys.includes(todayKey)) heading.textContent = 'This week';
else if (weekDays(now, -1)[0].key === keys[0]) heading.textContent = 'Last week';
else if (weekDays(now, 1)[0].key === keys[0]) heading.textContent = 'Next week';
else heading.textContent = `Week of ${days[0].month} ${days[0].date}`;
$('#week-range').textContent = range;
document.title = `${range} · Kris's Kitchen`;
$('#week-prev').setAttribute('href', `?week=${weekDays(start, -1)[0].key}`);
$('#week-next').setAttribute('href', `?week=${weekDays(start, 1)[0].key}`);
document.querySelectorAll<HTMLElement>('#week-list li[data-slot]').forEach((li) => {
  const day = days[Number(li.dataset.slot)];
  li.dataset.day = day.key;
  li.querySelector('.kk-week-day')!.textContent = `${day.short} ${day.month} ${day.date}${day.key === todayKey ? ' · Today' : ''}`;
  if (day.key === todayKey) {
    li.dataset.today = '';
    li.querySelector('.kk-week-day')!.setAttribute('aria-current', 'date');
  }
  rows.set(day.key, { li, cell: li.querySelector<HTMLElement>('.kk-week-cell')! });
});

const controller = mountWeek(days, new Set(recipes.keys()));
const undoBar = createUndoBar({ bar: $('#undo-bar'), stack: $('#bottom-stack'), expire: () => controller.dismissUndo() });
const undoText = $('#undo-text');
const shortOf = (key: string) => dayOf(key).short;

const SVG = 'http://www.w3.org/2000/svg';
function trashIcon(): SVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3');
  svg.append(path);
  return svg;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, role?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  if (role) node.dataset.role = role;
  return node;
};

function dinnerCell(day: WeekDay, recipeId: string, note: string | null, disabled: boolean): HTMLElement {
  const { name, tile } = recipes.get(recipeId)!;
  const card = el('div', 'kk-week-card', 'card');
  const words = el('button', 'kk-week-text -my-1 rounded-field px-2 hover:bg-base-200 active:bg-base-300', 'change');
  words.type = 'button';
  words.disabled = disabled;
  words.setAttribute('aria-label', `Change the dinner on ${day.long}`);
  const title = el('span', 'kk-week-name', 'name');
  title.dataset.id = recipeId;
  title.textContent = name;
  words.append(title);
  if (note) {
    const noteEl = el('span', 'kk-week-note', 'note');
    noteEl.textContent = note;
    words.append(noteEl);
  }
  const remove = el('button', 'kk-week-remove btn btn-circle btn-outline btn-primary', 'remove');
  remove.type = 'button';
  remove.disabled = disabled;
  remove.setAttribute('aria-label', `Remove ${name} from ${day.long}`);
  remove.append(trashIcon());
  card.append(tile.cloneNode(true), words, remove);
  // The red area under the card: a swipe slides the card left to show it. Not in the tab order, because the outlined
  // Remove icon button does the same job for keyboards and screen readers.
  const reveal = el('button', 'kk-week-reveal', 'reveal');
  reveal.type = 'button';
  reveal.tabIndex = -1;
  reveal.setAttribute('aria-hidden', 'true');
  reveal.disabled = disabled;
  const revealText = el('span', 'kk-week-reveal-text', 'reveal-text');
  revealText.textContent = 'Remove';
  reveal.append(trashIcon(), revealText);
  const swipe = el('div', 'kk-week-swipe');
  swipe.dataset.state = 'closed';
  swipe.append(reveal, card);
  return swipe;
}

function emptyCell(day: WeekDay, disabled: boolean): HTMLElement {
  const add = el('button', 'kk-week-add btn btn-dash btn-block rounded-box text-[15px] text-kk-accent', 'add');
  add.type = 'button';
  add.disabled = disabled;
  add.textContent = '+ Add a dinner';
  add.setAttribute('aria-label', `Add a dinner for ${day.long}`);
  return add;
}

function legacyCell(day: WeekDay, ids: readonly string[], disabled: boolean): HTMLElement {
  const list = el('div', 'flex flex-col gap-2 rounded-box bg-base-200 p-3');
  const hint = el('p', 'text-[13px] text-kk-muted');
  hint.textContent = 'Older plan with multiple dishes.';
  list.append(hint);
  for (const id of ids) {
    const link = el('a', 'font-bold text-kk-accent wrap-anywhere');
    link.textContent = recipes.get(id)?.name ?? id;
    if (recipes.has(id)) link.href = recipeHref(id);
    list.append(link);
  }
  const clear = el('button', 'btn btn-outline', 'clear');
  clear.type = 'button';
  clear.disabled = disabled;
  clear.textContent = 'Clear all dishes';
  clear.addEventListener('click', () => {
    if (!confirm(`Clear all ${ids.length} dishes for ${day.long}, ${day.month} ${day.date}? This cannot be undone.`)) return;
    void controller.remove(day.key, { confirmedDishes: ids }).then(() => refocus(day.key));
  });
  list.append(clear);
  return list;
}

let lastPlan: Plan | null = null;
function render(): void {
  const view = controller.view();
  if (view.unavailable || view.conflict) sheet.close();
  if (view.plan) lastPlan = view.plan;
  const note = noteText(view.note, nameOf);
  if (view.undo) {
    const { day, before, after } = view.undo;
    undoText.textContent = after ? `Planned ${nameOf(after)} for ${shortOf(day)}` : `Took ${nameOf(before!)} off ${shortOf(day)}`;
  }
  undoBar.show(view.undo);
  const disabled = view.unavailable || !!view.pending;
  if (!lastPlan) return;
  for (const day of days) {
    const { cell } = rows.get(day.key)!;
    const planned = lastPlan[day.key]?.recipeId;
    const legacy = lastPlan[day.key]?.legacy;
    const dayNote = view.note?.day === day.key ? note : null;
    const sig = `${legacy?.join(',') ?? planned}|${dayNote ?? ''}|${disabled}`;
    if (cell.dataset.sig === sig) continue;
    cell.dataset.sig = sig;
    if (legacy) cell.replaceChildren(legacyCell(day, legacy, disabled));
    else if (planned && recipes.has(planned)) cell.replaceChildren(dinnerCell(day, planned, dayNote, disabled));
    else cell.replaceChildren(emptyCell(day, disabled));
  }
}

let picking: { day: WeekDay; expected: string | null } | null = null;
function filterRecipes(): void {
  const query = search.value.trim().toLowerCase();
  let matches = 0;
  for (const { button, name } of recipes.values()) {
    const match = name.toLowerCase().includes(query);
    button.parentElement!.hidden = !match;
    if (match) matches++;
  }
  noResults.hidden = matches > 0;
}
search.addEventListener('input', filterRecipes);

function openSheet(day: WeekDay): void {
  picking = { day, expected: lastPlan?.[day.key]?.recipeId ?? null };
  sheetTitle.textContent = `Dinner for ${day.long}, ${day.month} ${day.date}`;
  search.value = '';
  filterRecipes();
  for (const recipe of recipes.values()) {
    const here = lastPlan?.[day.key]?.recipeId === recipe.id;
    const where = days.filter(({ key }) => lastPlan?.[key]?.recipeId === recipe.id).map(({ short }) => short);
    recipe.where.textContent = here ? 'Planned here' : where.length ? `Also on ${where.join(', ')}` : '';
  }
  sheet.showModal();
}

$('#week-list').addEventListener('click', (event) => {
  const target = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-role]');
  if (swallowClick || !target || target.disabled) return;
  const day = dayOf(target.closest<HTMLElement>('li[data-day]')!.dataset.day!);
  if (target.dataset.role === 'add' || target.dataset.role === 'change') openSheet(day);
  if (target.dataset.role === 'remove' || target.dataset.role === 'reveal') {
    tap();
    void controller.remove(day.key, { expected: lastPlan?.[day.key]?.recipeId ?? null }).then(() => refocus(day.key));
  }
});

function refocus(key: string): void {
  const active = document.activeElement;
  if (active && active !== document.body && active.isConnected && !sheet.contains(active)) return;
  rows.get(key)?.li.querySelector<HTMLElement>('[data-role="change"], [data-role="add"]')?.focus();
}

// Swipe left on a dinner: past about 40px it can rest open on the red Remove; a long swipe (more than half
// the row) says "Release to remove" and removes when the finger lifts. A mostly-vertical drag is just scrolling.
const REVEAL = 96;
const LONG = 0.55;
let openSwipe: HTMLElement | null = null;
let drag: { swipe: HTMLElement; x: number; y: number; start: number; mode: 'unknown' | 'swipe' | 'scroll'; offset: number; width: number } | null = null;
let swallowClick = false;

function setOffset(swipe: HTMLElement, offset: number, width: number): void {
  const card = swipe.querySelector<HTMLElement>('.kk-week-card')!;
  const reveal = swipe.querySelector<HTMLElement>('.kk-week-reveal')!;
  card.style.transform = offset === 0 ? '' : `translateX(${offset}px)`;
  reveal.style.width = `${-offset}px`;
  const long = -offset > width * LONG;
  reveal.dataset.long = long ? 'on' : 'off';
  reveal.querySelector('[data-role="reveal-text"]')!.textContent = long ? 'Release to remove' : 'Remove';
}
function settle(swipe: HTMLElement, state: 'open' | 'closed'): void {
  swipe.dataset.state = state;
  setOffset(swipe, state === 'open' ? -REVEAL : 0, swipe.getBoundingClientRect().width);
  if (state === 'open') openSwipe = swipe;
  else if (openSwipe === swipe) openSwipe = null;
}

const list = $('#week-list');
list.addEventListener('pointerdown', (event) => {
  const target = event.target as HTMLElement;
  const swipe = target.closest<HTMLElement>('.kk-week-swipe');
  if (openSwipe && openSwipe !== swipe) settle(openSwipe, 'closed');
  if (!swipe || target.closest('[data-role="reveal"]') || !event.isPrimary || swipe.querySelector(':disabled')) return;
  drag = { swipe, x: event.clientX, y: event.clientY, start: swipe.dataset.state === 'open' ? -REVEAL : 0, mode: 'unknown', offset: 0, width: swipe.getBoundingClientRect().width };
});
list.addEventListener('pointermove', (event) => {
  if (!drag) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (drag.mode === 'unknown') {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    drag.mode = Math.abs(dx) > Math.abs(dy) ? 'swipe' : 'scroll';
    if (drag.mode === 'swipe') {
      drag.swipe.dataset.state = 'dragging';
      drag.swipe.setPointerCapture?.(event.pointerId);
    }
  }
  if (drag.mode !== 'swipe') return;
  drag.offset = Math.min(0, Math.max(-drag.width, drag.start + dx));
  setOffset(drag.swipe, drag.offset, drag.width);
});
function endDrag(event: PointerEvent): void {
  const current = drag;
  drag = null;
  if (!current || current.mode !== 'swipe' || !current.swipe.isConnected) return;
  swallowClick = true;
  setTimeout(() => (swallowClick = false), 0);
  const row = current.swipe.closest<HTMLElement>('li[data-day]')!;
  const day = row.dataset.day!;
  if (event.type === 'pointercancel') return settle(current.swipe, 'closed');
  if (-current.offset > current.width * LONG) {
    settle(current.swipe, 'closed');
    tap();
    void controller.remove(day, { expected: lastPlan?.[day]?.recipeId ?? null });
  } else settle(current.swipe, -current.offset > REVEAL / 2 ? 'open' : 'closed');
}
list.addEventListener('pointerup', endDrag);
list.addEventListener('pointercancel', endDrag);

sheet.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-id]');
  if (!button || !picking || controller.view().pending) return;
  const { day, expected } = picking;
  picking = null;
  sheet.close();
  tap();
  void controller.plan(day.key, button.dataset.id!, { offerUndo: true, expected }).then(() => refocus(day.key));
});

// What a change did, for people who cannot see the row: a polite announcement.
let announced: unknown = null;
controller.subscribe(() => {
  const view = controller.view();
  if (view.note && view.note !== announced) {
    announced = view.note;
    live.textContent =
      noteText(view.note, nameOf) ?? `Planned ${nameOf((view.plan ?? lastPlan)?.[view.note.day]?.recipeId ?? '')} on ${longOf(view.note.day)}.`;
  }
});
controller.subscribe(render);
render();

$('#undo-button').addEventListener('click', () => void controller.undo());
