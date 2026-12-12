import { phoneStorage } from './phone-storage';

export const THEME_KEY = 'kk-theme';
export type ThemeChoice = 'light' | 'dark' | 'auto';
const BAR = { light: '#FAF6EF', dark: '#33251B' };

export const readTheme = (stored: string | null): ThemeChoice => (stored === 'light' || stored === 'dark' ? stored : 'auto');

export function applyTheme(choice: ThemeChoice, root: HTMLElement = document.documentElement): void {
  if (choice === 'auto') delete root.dataset.theme;
  else root.dataset.theme = `kk-${choice}`;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', choice === 'auto' ? 'light dark' : choice);
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const own = meta.media.includes('dark') ? BAR.dark : BAR.light;
    meta.content = choice === 'auto' ? own : BAR[choice];
  }
}

let revealing = false;
let wanted: ThemeChoice = 'auto';

function revealTheme(choice: ThemeChoice, from: Element | null): void {
  wanted = choice;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still || revealing || !document.startViewTransition || !from) {
    applyTheme(choice);
    return;
  }
  const box = from.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const transition = document.startViewTransition(() => applyTheme(wanted));
  revealing = true;
  transition.finished.finally(() => {
    revealing = false;
  });
  transition.ready
    .then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 450, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    })
    .catch(() => {});
}

export function mountThemePicker(picker: HTMLDetailsElement): void {
  const storage = phoneStorage();
  const radios = [...picker.querySelectorAll<HTMLInputElement>('input[data-theme-choice]')];
  const show = (choice: ThemeChoice) => {
    for (const radio of radios) radio.checked = radio.value === choice;
    picker.querySelector('summary')?.setAttribute('data-theme-now', choice);
  };
  document.addEventListener('click', (event) => {
    if (picker.open && !picker.contains(event.target as Node)) picker.open = false;
  });
  picker.addEventListener('click', (event) => {
    if (event.detail === 0 || !(event.target as Element).closest('label')) return;
    setTimeout(() => {
      picker.open = false;
      picker.querySelector('summary')?.focus({ preventScroll: true });
    });
  });
  picker.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && picker.open) {
      picker.open = false;
      picker.querySelector('summary')?.focus();
    }
  });
  show(readTheme(storage.getItem(THEME_KEY)));
  addEventListener('pageshow', (event) => {
    if (event.persisted) show(readTheme(document.documentElement.dataset.theme?.replace('kk-', '') ?? null));
  });
  for (const radio of radios) {
    radio.addEventListener('change', () => {
      const choice = readTheme(radio.value);
      try {
        if (choice === 'auto') storage.removeItem(THEME_KEY);
        else storage.setItem(THEME_KEY, choice);
      } catch {}
      revealTheme(choice, picker.querySelector('summary'));
      show(choice);
    });
  }
}
