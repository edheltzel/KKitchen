import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWeekController } from '../src/scripts/week-controller.ts';
import { createLocalWeekStore } from '../src/scripts/week-store.ts';
import { weekDays, dinnerOn } from '../src/scripts/week-plan.ts';
import { createWeekClient } from '../src/scripts/week-shared-client.ts';

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
let t = 0;
const now = () => (t += 5);
const days = weekDays(new Date(2026, 9, 29)).map((d) => d.key);
const [MON, TUE, WED, THU, FRI] = days;

/** One phone. `calls` records every save that reached the store, in order. */
function phone(backing = fakeStorage()) {
  const failures = { load: false, save: false };
  const inner = createLocalWeekStore({ storage: backing, now, failures });
  const calls = [];
  const store = { load: () => inner.load(), set: (day, id, before) => (calls.push([day, id]), inner.set(day, id, before)) };
  const controller = createWeekController({ store, days });
  return { controller, failures, calls, backing };
}
const dinner = (c, day) => dinnerOn(c.view().plan ?? {}, day);

test('Tonight uses the last dish; only the full confirmed dinner can be reduced to it, without partial Undo', async () => {
  const dishes = ['soup', 'roast'];
  const posts = [];
  const store = createWeekClient(days, async (_url, init) => {
    if (!init.body) return Response.json({ dinners: { [THU]: dishes } });
    const body = JSON.parse(init.body);
    posts.push(body);
    return Response.json(body);
  });
  const controller = createWeekController({ store, days });
  await controller.init();
  assert.equal(dinner(controller, THU), 'roast');
  await controller.remove(THU);
  await controller.remove(THU, { confirmedDishes: ['stew', 'roast'] });
  assert.equal(controller.view().conflict, THU);
  await controller.plan(THU, 'roast', { confirmedDishes: dishes, offerUndo: true });
  assert.deepEqual(posts, [{ day: THU, meal: 'dinner', recipes: ['roast'], seen: dishes, resolveLegacy: true }]);
  assert.equal(controller.view().plan[THU].legacy, undefined);
  assert.equal(controller.view().undo, null);
});

test('return events share one silent refresh and a pending refresh cannot redirect a removal', async () => {
  const { promise, resolve } = Promise.withResolvers();
  let loads = 0;
  const store = createWeekClient(days, async () => ++loads === 1 ? Response.json({ dinners: { [THU]: ['soup'] } }) : promise);
  const controller = createWeekController({ store, days });
  await controller.init();
  const pending = [];
  controller.subscribe(() => pending.push(controller.view().pending));
  const returning = Promise.all([controller.refresh(), controller.refresh()]);
  const removing = controller.remove(THU, { expected: 'soup' });
  resolve(Response.json({ dinners: { [THU]: ['roast'] } }));
  await returning;
  await removing;
  assert.equal(loads, 2);
  assert.ok(pending.every(value => value === null));
  assert.equal(dinner(controller, THU), 'roast');
  assert.equal(controller.view().conflict, THU);
});

test('retry after a lost response recognizes the saved dinner and can undo it', async () => {
  let posts = 0;
  const store = createWeekClient(days, async (_url, init) => {
    if (!init.body) return Response.json({ dinners: { [THU]: ['soup'] } });
    if (++posts === 1) throw new Error('response lost');
    if (posts === 2) return Response.json({ current: ['roast'] }, { status: 409 });
    return Response.json(JSON.parse(init.body));
  });
  const controller = createWeekController({ store, days });
  await controller.init();
  await controller.plan(THU, 'roast', { offerUndo: true });
  await controller.retry();
  assert.equal(controller.view().conflict, null);
  assert.deepEqual(controller.view().note, { kind: 'replaced', day: THU, replaced: 'soup' });
  await controller.undo();
  assert.equal(dinner(controller, THU), 'soup');
});

test('init loads the saved plan', async () => {
  const backing = fakeStorage();
  const a = phone(backing);
  await a.controller.init();
  await a.controller.plan(TUE, 'r1');
  const reopened = phone(backing);
  assert.equal(reopened.controller.view().plan, null, 'nothing before it loads');
  await reopened.controller.init();
  assert.equal(dinner(reopened.controller, TUE), 'r1');
});

test('planning an empty day: saved, and a "planned" note on that day', async () => {
  const { controller } = phone();
  await controller.init();
  await controller.plan(TUE, 'r1');
  assert.equal(dinner(controller, TUE), 'r1');
  assert.deepEqual(controller.view().note, { kind: 'planned', day: TUE });
});

test('planning on a day with a dinner replaces it (one dinner per day) and says what it replaced', async () => {
  const { controller } = phone();
  await controller.init();
  await controller.plan(TUE, 'r1');
  await controller.plan(TUE, 'r2');
  assert.equal(dinner(controller, TUE), 'r2');
  assert.deepEqual(controller.view().note, { kind: 'replaced', day: TUE, replaced: 'r1' });
});

test('planning a dinner twice keeps both dates', async () => {
  const { controller } = phone();
  await controller.init();
  await controller.plan(TUE, 'r1');
  await controller.plan(THU, 'r1');
  assert.equal(dinner(controller, THU), 'r1');
  assert.equal(dinner(controller, TUE), 'r1');
  assert.deepEqual(controller.view().note, { kind: 'planned', day: THU });
});

test('Undo restores the replaced dinner without touching other dates for that recipe', async () => {
  const { controller } = phone();
  await controller.init();
  await controller.plan(TUE, 'r1');
  await controller.plan(THU, 'r2');
  await controller.plan(THU, 'r1', { offerUndo: true });
  await controller.undo();
  assert.equal(dinner(controller, TUE), 'r1');
  assert.equal(dinner(controller, THU), 'r2');
  assert.equal(controller.view().note, null);
});

test('planning the same dinner on the same day changes nothing and saves nothing', async () => {
  const { controller, calls } = phone();
  await controller.init();
  await controller.plan(TUE, 'r1');
  const before = calls.length;
  await controller.plan(TUE, 'r1');
  assert.equal(calls.length, before);
});

test('remove clears the day, offers Undo, and Undo puts the same dinner back on the same day', async () => {
  const { controller } = phone();
  await controller.init();
  await controller.plan(WED, 'r1');
  await controller.remove(WED);
  assert.equal(dinner(controller, WED), null);
  assert.deepEqual(controller.view().undo, { day: WED, before: 'r1', after: null });
  await controller.undo();
  assert.equal(dinner(controller, WED), 'r1');
  assert.equal(controller.view().undo, null);
});

test('removing a day twice removes once: one save, and the Undo offer still holds the dinner', async () => {
  const { controller, calls } = phone();
  await controller.init();
  await controller.plan(WED, 'r1');
  const before = calls.length;
  await Promise.all([controller.remove(WED), controller.remove(WED)]); // a double tap
  await controller.remove(WED); // and a late third
  assert.equal(calls.length - before, 1);
  assert.deepEqual(controller.view().undo, { day: WED, before: 'r1', after: null });
});

test('removing an empty day does nothing', async () => {
  const { controller, calls } = phone();
  await controller.init();
  await controller.remove(WED);
  assert.equal(calls.length, 0);
  assert.equal(controller.view().undo, null);
});

test('Undo works once, and any other change dismisses the offer first', async () => {
  const { controller, calls } = phone();
  await controller.init();
  await controller.plan(WED, 'r1');
  await controller.remove(WED);
  await controller.undo();
  const saves = calls.length;
  await controller.undo();
  assert.equal(calls.length, saves, 'a second Undo does nothing');
  await controller.remove(WED);
  await controller.plan(FRI, 'r2');
  assert.equal(controller.view().undo, null, 'planning something else ends the offer');
  await controller.undo();
  assert.equal(dinner(controller, WED), null, 'so Undo cannot bring back an older removal');
});

test('dismissUndo ends the offer without changing the plan', async () => {
  const { controller } = phone();
  await controller.init();
  await controller.plan(WED, 'r1');
  await controller.remove(WED);
  controller.dismissUndo();
  assert.equal(controller.view().undo, null);
  assert.equal(dinner(controller, WED), null);
});

test('a removal on one phone is not brought back by the other phone saving afterwards', async () => {
  const backing = fakeStorage();
  const a = phone(backing);
  const b = phone(backing);
  await a.controller.init();
  await b.controller.init();
  await a.controller.plan(WED, 'r1');
  await b.controller.refresh();
  await b.controller.remove(WED);
  await a.controller.plan(THU, 'r2'); // A still shows Wednesday until it reloads, then saves another day
  await a.controller.refresh();
  assert.equal(dinner(a.controller, WED), null);
  assert.equal(dinner(a.controller, THU), 'r2');
});

test('when a save fails: unavailable, the plan is not trusted, the Undo offer goes, and Retry saves it', async () => {
  const { controller, failures } = phone();
  await controller.init();
  await controller.plan(WED, 'r1');
  await controller.remove(WED);
  assert.ok(controller.view().undo);
  failures.save = true;
  await controller.plan(THU, 'r2');
  const v = controller.view();
  assert.equal(v.unavailable, true);
  assert.equal(v.plan, null);
  assert.equal(v.undo, null);
  failures.save = false;
  await controller.retry();
  assert.equal(controller.view().unavailable, false);
  assert.equal(dinner(controller, THU), 'r2');
});

test('changes made while unavailable wait behind the failed one and Retry replays them in order', async () => {
  const { controller, failures, calls } = phone();
  await controller.init();
  failures.save = true;
  await controller.plan(TUE, 'r1');
  await controller.plan(TUE, 'r2');
  await controller.plan(THU, 'r3');
  failures.save = false;
  calls.length = 0;
  await controller.retry();
  assert.deepEqual(calls, [[TUE, 'r1'], [TUE, 'r2'], [THU, 'r3']]);
  assert.equal(dinner(controller, TUE), 'r2');
  assert.equal(dinner(controller, THU), 'r3');
});

test('Retry that fails again stays unavailable and keeps the order for the next Retry', async () => {
  const { controller, failures, calls } = phone();
  await controller.init();
  failures.save = true;
  await controller.plan(TUE, 'r1');
  await controller.plan(WED, 'r2');
  await controller.retry();
  assert.equal(controller.view().unavailable, true);
  failures.save = false;
  calls.length = 0;
  await controller.retry();
  assert.deepEqual(calls, [[TUE, 'r1'], [WED, 'r2']]);
  assert.equal(controller.view().unavailable, false);
});

test('Retry of a repeat still keeps both days', async () => {
  const { controller, failures } = phone();
  await controller.init();
  await controller.plan(TUE, 'r1');
  failures.save = true;
  await controller.plan(THU, 'r1');
  failures.save = false;
  await controller.retry();
  assert.equal(dinner(controller, THU), 'r1');
  assert.equal(dinner(controller, TUE), 'r1');
});

test('Retry refuses to overwrite a dinner changed on the other phone', async () => {
  const a = phone();
  const b = phone(a.backing);
  await Promise.all([a.controller.init(), b.controller.init()]);
  a.failures.save = true;
  await a.controller.plan(THU, 'soup', { offerUndo: true });
  await b.controller.plan(THU, 'roast');
  a.failures.save = false;
  await a.controller.retry();
  assert.equal(a.controller.view().conflict, THU);
  assert.equal(a.controller.view().undo, null);
  assert.equal(dinner(a.controller, THU), 'roast');
  await b.controller.refresh();
  assert.equal(dinner(b.controller, THU), 'roast');
});

test('a refreshed week cannot silently change what an already open picker replaces', async () => {
  const a = phone();
  const b = phone(a.backing);
  await Promise.all([a.controller.init(), b.controller.init()]);
  const expected = dinner(a.controller, THU);
  await b.controller.plan(THU, 'roast');
  await a.controller.refresh();
  await a.controller.plan(THU, 'soup', { offerUndo: true, expected });
  assert.equal(a.controller.view().conflict, THU);
  assert.equal(a.controller.view().undo, null);
  assert.equal(dinner(a.controller, THU), 'roast');
  assert.deepEqual(a.calls, []);
});

test('a stale Undo cannot overwrite another phone’s dinner', async () => {
  const a = phone();
  await a.controller.init();
  await a.controller.plan(THU, 'soup', { offerUndo: true });
  const b = phone(a.backing);
  await b.controller.init();
  await b.controller.plan(THU, 'roast');
  await a.controller.undo();
  assert.equal(a.controller.view().conflict, THU);
  assert.equal(dinner(a.controller, THU), 'roast');
  assert.equal(a.controller.view().undo, null);
});

test('a failed Undo can be retried after its original offer disappears', async () => {
  const { controller, failures } = phone();
  await controller.init();
  await controller.plan(THU, 'soup', { offerUndo: true });
  failures.save = true;
  await controller.undo();
  failures.save = false;
  await controller.retry();
  assert.equal(dinner(controller, THU), null);
  assert.equal(controller.view().undo, null);
});

test('a pending or failed shared save never announces success; retry honors the original snapshot', async () => {
  const { promise, resolve } = Promise.withResolvers();
  const posted = [];
  const store = createWeekClient(days, async (_url, init) => {
    if (!init.body) return Response.json({ dinners: { [THU]: ['soup'] } });
    posted.push(JSON.parse(init.body));
    if (posted.length === 1) return promise;
    return Response.json({ conflict: true, current: ['stew'] }, { status: 409 });
  });
  const controller = createWeekController({ store, days });
  await controller.init();
  const saving = controller.plan(THU, 'roast', { offerUndo: true });
  await Promise.resolve();
  assert.equal(controller.view().pending, 'saving');
  assert.equal(controller.view().note, null);
  assert.equal(controller.view().undo, null);
  resolve(new Response(null, { status: 503 }));
  await saving;
  assert.equal(controller.view().unavailable, true);
  assert.equal(controller.view().undo, null);
  await controller.retry();
  assert.deepEqual(posted[0], { day: THU, meal: 'dinner', recipes: ['roast'], seen: ['soup'] });
  assert.deepEqual(posted[1], posted[0]);
  assert.equal(controller.view().conflict, THU);
  assert.equal(dinner(controller, THU), 'stew');
  assert.equal(controller.view().undo, null);
});

test('a failed first load is retried; nothing else is saved while it is unavailable', async () => {
  const { controller, failures } = phone();
  failures.load = true;
  await controller.init();
  assert.equal(controller.view().unavailable, true);
  failures.load = false;
  await controller.retry();
  assert.equal(controller.view().unavailable, false);
  assert.deepEqual(controller.view().plan, {});
});

test('subscribers hear about each change and can stop listening', async () => {
  const { controller } = phone();
  let heard = 0;
  const stop = controller.subscribe(() => heard++);
  await controller.init();
  assert.ok(heard > 0);
  stop();
  const after = heard;
  await controller.plan(TUE, 'r1');
  assert.equal(heard, after);
});
