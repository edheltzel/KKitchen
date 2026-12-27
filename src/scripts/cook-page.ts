// Cooking mode: Gather, one screen per step, Done. Position is the address hash (replaceState, see docs/cooking-mode-notes.md);
// ticks share the recipe page's store and controller; Done reuses the ratings controller; wake-lock.ts keeps the screen on.
import { tickBoxClass, tickRowClass } from '../lib/ui';
import { createSession } from './browse-state';
import { back, encode, next, parse, segments, stepCount, type CookState } from './cook-machine';
import { exitAction } from './cook-exit';
import { checklist } from './checklist';
import { mountRatings } from './ratings-ui';
import { mountUndoSlot } from './undo-mount';
import { pageSession } from './phone-storage';
import { INTERACTIVE, tapDecision } from './tap-zones';
import { browserWakeApi, createWakeLock, type WakeStatus } from './wake-lock';
import { cookingTools, servingSize } from './cooking-tools';

const $ = <T extends HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;
const article = $('#cook');
const recipeId = article.dataset.id!;
const total = Number(article.dataset.total);
const data: { steps: { text: string; uses: string[] }[]; items: Record<string, string> } = JSON.parse($('#cook-data').textContent ?? '{}');

const slot = mountUndoSlot({ bar: $('#undo-bar'), stack: $('#bottom-stack'), text: $('#undo-text'), button: $('#undo-button') });
const { controller: ratings } = mountRatings({ root: article, cards: [article], slot });
void ratings.init();

const gatherBoxes = [...document.querySelectorAll<HTMLInputElement>('input[data-item]')];
const ticks = checklist(recipeId, gatherBoxes, slot);
const portion = servingSize(article, gatherBoxes);
const showTimers = cookingTools(article);
const positionKey = `kk:step:${document.documentElement.dataset.person}:${recipeId}`;

const DISMISS_KEY = 'kk:wake-banner-dismissed';
const wakeStatus = $('#wake-status');
const wakeBanner = $('#wake-banner');
const sessionStore = pageSession();
let dismissed = sessionStore.getItem(DISMISS_KEY) === '1';
function renderWake(status: WakeStatus): void {
  wakeStatus.dataset.status = status;
  wakeStatus.hidden = status === 'off';
  $('#wake-text').textContent = status === 'on' ? 'Screen stays on' : 'Screen may sleep';
  wakeBanner.hidden = status !== 'failed' || dismissed;
}
const wake = createWakeLock({ api: browserWakeApi(), isVisible: () => document.visibilityState === 'visible', onChange: renderWake });
$('#wake-dismiss').addEventListener('click', () => {
  dismissed = true;
  sessionStore.setItem(DISMISS_KEY, '1');
  renderWake(wake.status());
});

let state: CookState = parse(location.hash, total);
const screens = { gather: $('#screen-gather'), step: $('#screen-step'), done: $('#screen-done') };
const segEls = [...document.querySelectorAll<HTMLElement>('.kk-seg')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

function renderUseNow(ids: readonly string[]): void {
  const list = $('#use-now');
  list.replaceChildren(
    ...ids.map((id) => {
      const li = document.createElement('li');
      const label = document.createElement('label');
      label.className = tickRowClass;
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.className = tickBoxClass;
      box.dataset.use = id;
      box.checked = ticks.view().checked.has(id);
      box.addEventListener('change', () => ticks.toggle(id));
      const text = document.createElement('span');
      text.textContent = portion(data.items[id] ?? '');
      label.append(box, text);
      li.append(label);
      return li;
    }),
  );
  $('#use-now-wrap').hidden = ids.length === 0;
}

function renderTicks(): void {
  const { checked, unavailable } = ticks.view();
  for (const box of gatherBoxes) box.checked = checked.has(box.dataset.item!);
  for (const box of document.querySelectorAll<HTMLInputElement>('input[data-use]')) box.checked = checked.has(box.dataset.use!);
  const ready = gatherBoxes.filter((box) => box.checked).length;
  $('#ready-count').textContent = `${ready} of ${gatherBoxes.length} ready · tap a row`;
  $('#ticks-unavailable').hidden = !unavailable;
  // Done says the checks are cleared only while that is true: Undo (or a tick) brings them back and the line goes away.
  $('.kk-done-note').hidden = unavailable || checked.size > 0;
}

function render(): void {
  for (const [name, el] of Object.entries(screens)) el.hidden = name !== state.phase;
  segments(state, total).forEach((segment, i) => {
    segEls[i].dataset.state = segment;
    const word = segment === 'current' ? 'current' : segment === 'done' ? 'done' : 'to do';
    segEls[i].setAttribute('aria-label', `Step ${i + 1} of ${total}: ${word}`);
    if (segment === 'current') segEls[i].setAttribute('aria-current', 'step');
    else segEls[i].removeAttribute('aria-current');
  });
  if (state.phase === 'step') {
    const step = data.steps[state.index];
    $('#step-heading').textContent = stepCount(state, total);
    $('#step-text').textContent = step.text;
    sessionStore.setItem(positionKey, String(state.index + 1));
    showTimers(step.text, state.index + 1);
    renderUseNow(step.uses);
    $('#next').firstChild!.textContent = state.index + 1 < total ? 'Next step ' : 'Finish ';
  } else if (state.phase === 'done') {
    sessionStore.removeItem(positionKey);
  }
  renderTicks();
}

function focusHeading(): void {
  const id = state.phase === 'gather' ? 'gather-title' : state.phase === 'step' ? 'step-heading' : 'done-title';
  $(`#${id}`).focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: reduced.matches ? 'auto' : 'smooth' });
}

function go(target: CookState): void {
  const before = state;
  state = target;
  history.replaceState(history.state, '', location.pathname + location.search + encode(state));
  render();
  focusHeading();
  if (state.phase === 'done') {
    void wake.release();
    // Only arriving from a step clears the checks: a reload on #done (or a hashchange) renders without calling go().
    if (before.phase !== 'done') ticks.reset({ text: 'Ingredient checks cleared' });
  } else {
    void wake.acquire();
  }
}

$('#start').addEventListener('click', () => go(next(state, total)));
$('#next').addEventListener('click', () => go(next(state, total)));
$('#back-step').addEventListener('click', () => go(back(state, total)));

document.addEventListener('click', (event) => {
  if (state.phase !== 'step' || event.defaultPrevented) return;
  const rect = article.getBoundingClientRect();
  const target = event.target instanceof Element ? event.target : null;
  const action = tapDecision({
    x: event.clientX - rect.left,
    width: rect.width,
    onInteractive: target?.closest(INTERACTIVE) != null,
    selectionText: String(window.getSelection() ?? ''),
    canForward: state.index + 1 < total,
  });
  if (action === 'next') go(next(state, total));
  else if (action === 'back') go(back(state, total));
});

const exit = $<HTMLAnchorElement>('#exit');
exit.addEventListener('click', (event) => {
  void wake.release();
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (exitAction({ referrer: document.referrer, origin: location.origin, recipeId, historyLength: history.length }) === 'back') {
    event.preventDefault();
    history.back();
  }
});
const session = createSession(sessionStore);
$<HTMLAnchorElement>('#back-to-recipes').href = session.recipesHref();

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    void wake.onVisible();
  }
});
addEventListener('pagehide', () => void wake.release());
addEventListener('pageshow', (event) => {
  if (event.persisted) {
    if (state.phase === 'step') renderUseNow(data.steps[state.index].uses);
    void ratings.refresh();
    if (state.phase !== 'done') void wake.acquire();
  }
});
addEventListener('hashchange', () => {
  state = parse(location.hash, total);
  render();
});
ticks.subscribe(renderTicks);
ticks.init();
render();
if (state.phase !== 'done') void wake.acquire();
