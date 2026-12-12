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

export function mountThemePicker(picker: HTMLElement): void {
  const storage = phoneStorage();
  const buttons = [...picker.querySelectorAll<HTMLButtonElement>('button[data-theme-choice]')];
  const show = (choice: ThemeChoice) => {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.themeChoice === choice));
  };
  show(readTheme(storage.getItem(THEME_KEY)));
  addEventListener('pageshow', (event) => {
    if (event.persisted) show(readTheme(document.documentElement.dataset.theme?.replace('kk-', '') ?? null));
  });
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const choice = readTheme(button.dataset.themeChoice ?? null);
      try {
        if (choice === 'auto') storage.removeItem(THEME_KEY);
        else storage.setItem(THEME_KEY, choice);
      } catch {}
      applyTheme(choice);
      show(choice);
    });
  }
}
