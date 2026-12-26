import { scaledIngredient, stepTimers } from './kitchen-math';
import { pageSession, phoneStorage } from './phone-storage';

export function servingSize(root: HTMLElement, boxes: HTMLInputElement[]) {
  const base = Number(root.dataset.serves);
  const input = document.querySelector<HTMLInputElement>('#servings');
  const key = `kk:servings:${document.documentElement.dataset.person}:${root.dataset.id}`;
  const storage = pageSession();
  const original = boxes.map(box => box.nextElementSibling!.textContent!);
  const hint = document.querySelector<HTMLElement>('#scaled-hint')!;
  let ratio = 1;
  function apply(count: number) {
    if (!base || !Number.isInteger(count) || count < 1 || count > 1000) return;
    ratio = count / base;
    if (input) input.value = String(count);
    hint.hidden = ratio === 1;
    hint.textContent = `Ingredients for ${count}. Check quantities in the original steps, which serve ${base}.`;
    boxes.forEach((box, i) => { box.nextElementSibling!.textContent = scaledIngredient(original[i], ratio); });
  }
  if (input) {
    input.addEventListener('input', () => {
      if (!input.validity.valid) return;
      storage.setItem(key, input.value);
      apply(input.valueAsNumber);
    });
    input.addEventListener('change', () => {
      if (!input.validity.valid) input.value = String(Math.round(base * ratio));
    });
    document.querySelector('#original-servings')!.addEventListener('click', () => {
      storage.removeItem(key);
      apply(base);
    });
  }
  const restore = () => apply(Number(storage.getItem(key)) || base);
  restore();
  addEventListener('pageshow', event => { if (event.persisted) restore(); });
  return (line: string) => scaledIngredient(line, ratio);
}

export function cookingTools(root: HTMLElement) {
  const storage = phoneStorage();
  const larger = document.querySelector<HTMLButtonElement>('#large-text')!;
  function resize(large: boolean) {
    larger.setAttribute('aria-pressed', String(large));
    root.classList.toggle('kk-large', large);
  }
  resize(storage.getItem('kk:large') === '1');
  larger.onclick = () => {
    const large = larger.getAttribute('aria-pressed') !== 'true';
    resize(large);
    try { storage.setItem('kk:large', large ? '1' : '0'); } catch { /* This page only. */ }
  };

  const key = `kk:timers:${document.documentElement.dataset.person}:${root.dataset.id}`;
  const active = document.querySelector<HTMLElement>('#active-timers')!;
  const choices = document.querySelector<HTMLElement>('#timer-choices')!;
  const timers = new Map<string, number>();
  const session = pageSession();
  const stored = session.getItem(key);
  if (stored) {
    const entries: [string, number][] = JSON.parse(stored);
    for (const [name, end] of entries) timers.set(name, end);
  }
  let interval = 0;
  function render() {
    clearInterval(interval);
    active.replaceChildren();
    session.setItem(key, JSON.stringify([...timers]));
    const rows = [...timers].map(([name, end]) => {
      const row = document.createElement('div');
      row.className = 'flex items-center justify-between gap-2';
      const clock = document.createElement('span');
      clock.setAttribute('role', 'timer');
      const cancel = document.createElement('button');
      cancel.className = 'btn btn-ghost rounded-full';
      cancel.setAttribute('aria-label', `Dismiss ${name}`);
      cancel.textContent = 'Cancel';
      cancel.onclick = () => { timers.delete(name); render(); };
      row.append(clock, cancel);
      active.append(row);
      return { name, end, clock, cancel };
    });
    for (const button of choices.querySelectorAll('button')) button.disabled = timers.has(button.name);
    function update() {
      let running = false;
      for (const { name, end, clock, cancel } of rows) {
        const left = Math.ceil((end - Date.now()) / 1000);
        if (left <= 0) {
          if (cancel.textContent === 'Done') continue;
          const firstAlert = timers.get(name) !== 0;
          if (firstAlert) {
            timers.set(name, 0);
            session.setItem(key, JSON.stringify([...timers]));
            clock.setAttribute('role', 'alert');
          }
          clock.textContent = `${name} · Time's up!`;
          cancel.textContent = 'Done';
          if (firstAlert) navigator.vibrate?.([200, 100, 200]);
        } else {
          running = true;
          const parts = [Math.floor(left / 60) % 60, left % 60].map(n => String(n).padStart(2, '0'));
          if (left >= 3600) parts.unshift(String(Math.floor(left / 3600)));
          clock.textContent = `${name} · ${parts.join(':')}`;
        }
      }
      if (!running) clearInterval(interval);
    }
    if (rows.length) {
      interval = window.setInterval(update, 1000);
      update();
    }
  }
  render();
  return (text: string, step: number) => {
    choices.replaceChildren();
    for (const seconds of stepTimers(text)) {
      const button = document.createElement('button');
      const label = seconds % 3600 === 0 ? `${seconds / 3600} h` : seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds} sec`;
      button.className = 'btn btn-outline btn-primary rounded-full';
      button.name = `Step ${step} · ${label}`;
      button.textContent = `Start ${label} timer`;
      button.disabled = timers.has(button.name);
      button.onclick = () => { timers.set(button.name, Date.now() + seconds * 1000); render(); };
      choices.append(button);
    }
  };
}
