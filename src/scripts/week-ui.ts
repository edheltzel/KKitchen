import { PLAN_KEY, planStore } from './import-local';
import { phoneStorage } from './phone-storage';
import { createWeekController } from './week-controller';
import { dateKey, dinnerOn, type Plan, type WeekDay } from './week-plan';
import { createWeekClient } from './week-shared-client';

const local = document.querySelector('[data-local-week]') !== null;
type DinnerListener = (id: string | null) => void;
let watchCalendar: ((update: DinnerListener) => void) | undefined;

function onReturn(refresh: () => void): void {
  let frame = 0;
  function schedule(): void {
    if (frame || document.visibilityState !== 'visible') return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      refresh();
    });
  }
  addEventListener('pageshow', (event) => event.persisted && schedule());
  addEventListener('focus', schedule);
  document.addEventListener('visibilitychange', schedule);
  if (local) addEventListener('storage', (event) => event.key === PLAN_KEY && refresh());
}

export function mountWeek(days: WeekDay[], ids: ReadonlySet<string>) {
  const keys = days.map(({ key }) => key);
  const store = local ? planStore(phoneStorage(), ids) : createWeekClient(keys);
  const controller = createWeekController({ store, days: keys });
  const today = dateKey(new Date());
  if (keys.includes(today)) {
    watchCalendar = (update) => {
      let last: Plan | undefined;
      const sync = () => {
        const { plan, pending, unavailable } = controller.view();
        if (pending || plan === last) return;
        if (plan) {
          last = plan;
          const id = dinnerOn(plan, today);
          update(id && ids.has(id) ? id : null);
        } else if (unavailable && !last) update(null);
      };
      controller.subscribe(sync);
      sync();
    };
  }

  const banner = document.getElementById('week-unavailable')!;
  const message = banner.querySelector('p')!;
  const retry = document.getElementById('week-retry')!;
  retry.addEventListener('click', () => void controller.retry());
  controller.subscribe(() => {
    const { pending, unavailable, conflict } = controller.view();
    banner.hidden = pending !== 'saving' && !unavailable && !conflict;
    retry.hidden = !!pending;
    if (pending === 'saving') message.textContent = 'Saving dinner…';
    else if (pending === 'loading') message.textContent = 'Loading dinners…';
    else if (unavailable) message.textContent = 'Week plan unavailable. Tap Retry to try again.';
    else if (conflict) {
      const date = days.find(({ key }) => key === conflict)!;
      message.textContent = `Dinner changed for ${date.month} ${date.date}. Check the new plan before choosing again.`;
    }
    retry.textContent = conflict ? 'Refresh' : 'Retry';
  });
  onReturn(() => {
    const view = controller.view();
    if (view.pending || view.unavailable) return;
    if (dateKey(new Date()) !== today) location.reload();
    else void controller.refresh();
  });
  void controller.init();
  return controller;
}

/** Use the calendar's confirmed snapshot when it includes today, including on Undo and conflicts. */
export function watchTonight(update: DinnerListener): void {
  if (watchCalendar) return watchCalendar(update);
  let request = 0;
  async function load(): Promise<void> {
    const ticket = ++request;
    const day = dateKey(new Date());
    const store = local ? planStore(phoneStorage(), new Set()) : createWeekClient([day]);
    const plan = await store.load().catch(() => null);
    if (ticket === request) update(plan ? dinnerOn(plan, day) : null);
  }
  onReturn(load);
  void load();
}
