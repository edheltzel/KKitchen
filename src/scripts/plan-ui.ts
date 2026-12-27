import { dateKey, noteText, weekDays, weekRange } from './week-plan';
import { mountWeek } from './week-ui';
import { tap } from './haptic';
import type { createUndoSlot, UndoOffer } from './undo-slot';

const $ = <T extends HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;

/**
 * `cards` are the elements (with data-id and a [data-role="plan"] button) that can be planned; `names` is EVERY
 * approved recipe id and name, because the sheet says "Replaces <name>" for dinners that are not on this page and
 * the store must know every id (an id it does not know is refused).
 */
export function mountPlanSheet({
  cards: elements,
  names,
  slot,
}: {
  cards: HTMLElement[];
  names: ReadonlyMap<string, string>;
  slot: ReturnType<typeof createUndoSlot>;
}): void {
  const sheet = $<HTMLDialogElement>('#plan-sheet');
  const title = $('#plan-title');
  const live = $('#plan-live');
  const cards = elements.map((el) => ({
    el,
    id: el.dataset.id!,
    button: el.querySelector<HTMLButtonElement>('[data-role="plan"]')!,
    status: el.querySelector<HTMLElement>('[data-role="plan-status"]')!,
  }));
  const nameOf = (id: string) => names.get(id) ?? 'an unavailable recipe';
  const now = new Date();
  const today = dateKey(now);
  const weeks = [weekDays(now), weekDays(now, 1)];
  const days = weeks.flat();
  const controller = mountWeek(days, new Set(names.keys()));
  const slots = [...sheet.querySelectorAll<HTMLButtonElement>('button[data-slot]')];
  const weekButtons = [$('#plan-this'), $('#plan-next')];
  let selected = 0;
  let picking: (typeof cards)[number] | null = null;
  let offered: { undo: object; offer: UndoOffer } | null = null;

  function drawPicker(): void {
    if (!picking || sheet.dataset.picked) return;
    const { plan, pending } = controller.view();
    const week = weeks[selected];
    $('#plan-range').textContent = weekRange(week);
    for (const [i, weekButton] of weekButtons.entries()) {
      weekButton.setAttribute('aria-pressed', String(i === selected));
      weekButton.classList.toggle('btn-ghost', i !== selected);
      weekButton.classList.toggle('text-kk-accent', i !== selected);
    }
    for (const [i, button] of slots.entries()) {
      const { key, long, month, date } = week[i];
      const here = plan?.[key]?.recipeId;
      const legacy = plan?.[key]?.legacy;
      button.disabled = !plan || !!pending;
      button.dataset.day = key;
      button.dataset.state = here === picking.id ? 'here' : here ? 'taken' : 'free';
      if (key === today) button.setAttribute('aria-current', 'date');
      else button.removeAttribute('aria-current');
      button.querySelector('[data-role="day-label"]')!.textContent = `${long}, ${month} ${date}`;
      let status = 'Free';
      if (!plan || pending) status = 'Loading…';
      else if (legacy) status = `Replace all ${legacy.length} dishes`;
      else if (here === picking.id) status = 'Planned here';
      else if (here) status = `Replaces ${nameOf(here)}`;
      button.querySelector('[data-role="day-status"]')!.textContent = key === today ? `${status} (today)` : status;
    }
  }

  function render(): void {
    const { plan, note, undo, pending, unavailable, conflict } = controller.view();
    if (unavailable || conflict) sheet.close();
    else drawPicker();
    const message = noteText(note, nameOf);
    for (const card of cards) {
      const where: string[] = [];
      for (const day of days) {
        if (plan?.[day.key]?.recipeId === card.id) where.push(day.key >= weeks[1][0].key ? `next ${day.short}` : day.short);
      }
      const parts = where.length ? [`On ${where.join(', ')}`] : [];
      if (message && note && plan?.[note.day]?.recipeId === card.id) parts.push(message);
      card.status.textContent = parts.join('. ');
      card.status.hidden = !parts.length;
      card.button.disabled = !plan || !!pending;
    }
    if (!undo || !undo.after) {
      if (offered) slot.retract(offered.offer);
      offered = null;
    } else if (offered?.undo !== undo) {
      const date = days.find(({ key }) => key === undo.day)!;
      const when = date.key >= weeks[1][0].key ? `next ${date.long}` : date.long;
      const text = [`${nameOf(undo.after)} planned for ${when}`, message].filter(Boolean).join('. ');
      offered = {
        undo,
        offer: { text, run: () => void controller.undo(), drop: () => controller.dismissUndo() },
      };
      slot.offer(offered.offer);
    }
  }

  weekButtons.forEach((button, i) => button.addEventListener('click', () => {
    selected = i;
    drawPicker();
  }));
  for (const card of cards) {
    card.button.addEventListener('click', () => {
      picking = card;
      selected = 0;
      title.textContent = `Plan ${card.el.querySelector('h1, h2')!.textContent}`;
      drawPicker();
      sheet.showModal();
    });
  }

  function flash(card: (typeof cards)[number]): void {
    card.status.dataset.flash = 'on';
    card.status.addEventListener('animationend', () => delete card.status.dataset.flash, { once: true });
  }

  sheet.addEventListener('click', async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-day]');
    if (!button || button.disabled || !picking || sheet.dataset.picked) return;
    const card = picking;
    const day = button.dataset.day!;
    const entry = controller.view().plan?.[day];
    const confirmedDishes = entry?.legacy;
    if (confirmedDishes) {
      const date = button.querySelector('[data-role="day-label"]')!.textContent;
      if (!confirm(`Replace ${confirmedDishes.map(nameOf).join(', ')} with only ${nameOf(card.id)} for ${date}? This cannot be undone.`)) return;
    } else if (entry?.recipeId === card.id) return sheet.close();
    picking = null;
    for (const slot of slots) slot.disabled = true;
    button.querySelector('[data-role="day-status"]')!.textContent = 'Saving…';
    await controller.plan(day, card.id, { offerUndo: true, expected: entry?.recipeId ?? null, confirmedDishes });
    const { plan, conflict, unavailable } = controller.view();
    if (unavailable || conflict || plan?.[day]?.legacy || plan?.[day]?.recipeId !== card.id) return;
    tap();
    flash(card);
    live.textContent = `${nameOf(card.id)} planned for ${button.querySelector('[data-role="day-label"]')!.textContent}.`;
    if (!sheet.open) return;
    sheet.dataset.picked = 'on';
    button.disabled = false;
    button.dataset.picked = 'on';
    button.querySelector('[data-role="day-status"]')!.textContent = 'Planned';
    const close = window.setTimeout(() => sheet.close(), 450);
    sheet.addEventListener('close', () => {
      clearTimeout(close);
      delete sheet.dataset.picked;
      delete button.dataset.picked;
    }, { once: true });
  });
  sheet.addEventListener('close', () => { picking = null; });
  controller.subscribe(render);
  render();
}
