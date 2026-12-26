// The ratings buttons, "Rating as" Ed / Kristina picker, status lines, Family favorite badge, the
// "Ratings unavailable" banner and the Undo offer, for any page whose cards look like RatingBlock.astro.
// Shared by the Recipes grid and the recipe page. Everything drawn is a fixed label or a value from a fixed
// list, set through textContent. The behaviour itself lives in ratings-controller.ts (no DOM, tested there).
import { PERSON_LABEL, PEOPLE, RATING_LABEL, isFamilyFavorite, ratingOf, type Person, type Rating } from './ratings';
import { RATINGS_KEY, createIdentity, createLocalRatingsStore } from './ratings-store';
import { createRatingsController, type RatingsView } from './ratings-controller';
import { pageSession, phoneStorage } from './phone-storage';
import { tap } from './haptic';
import type { UndoOffer, createUndoSlot } from './undo-slot';

const $ = <T extends HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;

const knownPerson = (value: unknown): Person | null => PEOPLE.find((person) => person === value) ?? null;

function signedInPerson(): Person | null {
  return knownPerson(document.documentElement.dataset.person ?? /(?:^|;\s*)kk-person=([^;]*)/.exec(document.cookie)?.[1]);
}

/** The first visit to a prerendered page can skip the middleware that sets the identity cookie. */
export async function resolveSignedInPerson(): Promise<Person | null> {
  const signedIn = signedInPerson();
  if (signedIn) return signedIn;
  try {
    const response = await fetch('/api/who', { cache: 'no-store' });
    if (!response.ok) return null;
    const { person }: { person?: unknown } = await response.json();
    return knownPerson(person);
  } catch {
    return null;
  }
}

/** `cards` are the elements with a data-id that hold a RatingBlock; clicks are handled once, on `root`. */
export function mountRatings({
  root,
  cards: elements,
  slot,
  inlinePicker,
  signedIn = signedInPerson(),
}: {
  root: HTMLElement;
  cards: HTMLElement[];
  slot: ReturnType<typeof createUndoSlot>;
  signedIn?: Person | null;
  /** When given, a rating tap with nobody picked opens this Ed / Kristina row in place, instead of scrolling to the bottom picker. */
  inlinePicker?: HTMLElement;
}) {
  const meSelects = [...document.querySelectorAll<HTMLSelectElement>('select[data-me]')];
  const meHint = $('#me-hint');
  const unavailableBar = $('#ratings-unavailable');
  const cards = elements.map((el) => ({
    el,
    id: el.dataset.id!,
    badge: el.querySelector<HTMLElement>('[data-role="family-badge"]')!,
    buttons: [...el.querySelectorAll<HTMLButtonElement>('button[data-rating]')],
    unrated: el.querySelector<HTMLElement>('[data-unrated]'),
    lines: PEOPLE.map((person) => ({ person, el: el.querySelector<HTMLElement>(`[data-person="${person}"]`)! })),
  }));

  const storage = phoneStorage();
  const choice = signedIn ? createIdentity(pageSession(), `kk:rater:${signedIn}`) : createIdentity(storage);
  const identity = { get: () => choice.get() ?? signedIn, set: choice.set };
  const sharedStore = {
    async load() {
      const response = await fetch('/api/ratings');
      if (!response.ok) throw new Error('ratings unavailable');
      return (await response.json()).ratings;
    },
    async set(recipeId: string, person: 'ed' | 'kristina', value: Rating | null) {
      const response = await fetch('/api/ratings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ recipeId, person, value }),
      });
      if (!response.ok) throw new Error('ratings unavailable');
      return (await response.json()).ratings;
    },
  };
  const controller = createRatingsController({
    store: signedIn ? sharedStore : createLocalRatingsStore({ storage }),
    identity,
  });

  // The Undo offer on the shared bar: one per controller undo, so the bar's 10 second clock does not restart on redraws.
  let offered: { undo: object; offer: UndoOffer } | null = null;
  function syncUndo(view: RatingsView): void {
    if (!view.undo) {
      if (offered) slot.retract(offered.offer);
      offered = null;
      return;
    }
    if (offered?.undo !== view.undo) {
      offered = {
        undo: view.undo,
        offer: { text: 'Family favorite removed', run: () => void controller.undo(), drop: () => controller.dismissUndo() },
      };
    }
    slot.offer(offered.offer);
  }

  function render(): void {
    const view = controller.view();
    const { ratings, me, unavailable } = view;
    for (const card of cards) {
      for (const line of card.lines) {
        const value = ratings ? ratingOf(ratings, card.id, line.person) : null;
        if (card.unrated) line.el.hidden = !unavailable && !value;
        line.el.textContent = `${PERSON_LABEL[line.person]}: ${unavailable ? 'unavailable' : value ? RATING_LABEL[value] : 'not rated yet'}`;
      }
      if (card.unrated) card.unrated.hidden = card.lines.some((line) => !line.el.hidden);
      for (const button of card.buttons) {
        const mine = me && ratings ? ratingOf(ratings, card.id, me) : null;
        button.setAttribute('aria-pressed', String(mine === button.dataset.rating));
        button.disabled = unavailable; // with nobody picked a tap leads to the picker instead
      }
      card.badge.hidden = !(ratings && isFamilyFavorite(ratings, card.id));
    }
    for (const select of meSelects) select.value = me ?? '';
    const label = document.querySelector('#active-rater');
    if (label) label.textContent = me ? `Rating as ${PERSON_LABEL[me]}` : '';
    meHint.hidden = me !== null;
    if (me !== null && inlinePicker) inlinePicker.hidden = true;
    if (me !== null) meHint.dataset.nudge = 'off';
    unavailableBar.hidden = !unavailable;
    syncUndo(view);
  }

  // A rating tap with nobody picked: take them to the picker and point at the hint. Nothing is saved.
  // The card they tapped is remembered, so picking a person takes them back to it.
  let tappedCard: HTMLElement | null = null;
  function nudgePicker(card: HTMLElement): void {
    if (inlinePicker) {
      // In place: the row opens right under the buttons, nothing scrolls unless it would be cut off, and there is no card to return to.
      inlinePicker.hidden = false;
      inlinePicker.scrollIntoView({ block: 'nearest' });
      inlinePicker.querySelector<HTMLSelectElement>('select[data-me]')?.focus({ preventScroll: true });
      return;
    }
    tappedCard = card;
    meHint.dataset.nudge = 'on';
    $('#me-picker').scrollIntoView({ block: 'center' });
    meSelects[0]?.focus({ preventScroll: true });
  }

  root.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-rating]');
    const card = button?.closest<HTMLElement>('[data-id]');
    const id = card?.dataset.id;
    if (!button || !card || !id) return;
    if (controller.view().me === null) return nudgePicker(card);
    tap();
    void controller.tap(id, button.dataset.rating as Rating);
  });
  for (const select of meSelects) {
    select.addEventListener('change', () => {
      const person = knownPerson(select.value);
      if (!person) return;
      controller.setMe(person);
      if (tappedCard?.isConnected && !tappedCard.hidden) tappedCard.scrollIntoView({ block: 'center' }); // back to where they were
      tappedCard = null;
    });
  }
  $('#ratings-retry').addEventListener('click', () => void controller.retry());
  controller.subscribe(render);
  // Another tab, or coming back to the app, may have changed the ratings.
  addEventListener('storage', (event) => event.key === RATINGS_KEY && void controller.refresh());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void controller.refresh());
  addEventListener('pageshow', (event) => {
    const person = identity.get();
    if (event.persisted && person && person !== controller.view().me) controller.setMe(person);
  });
  render();
  return { controller };
}
