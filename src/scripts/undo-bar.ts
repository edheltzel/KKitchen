import { tap } from './haptic';

export function createUndoBar({
  bar,
  stack,
  expire,
  seconds = 10,
}: {
  bar: HTMLElement;
  stack: HTMLElement;
  expire: () => void;
  seconds?: number;
}) {
  let timer = 0;
  let shown: object | null = null;
  let held = 0;
  let returnTo: HTMLElement | null = null;
  const live = document.getElementById('undo-live');
  const message = bar.querySelector<HTMLElement>('#undo-text');
  const updateTabStop = () => {
    if (message) message.tabIndex = message.scrollHeight > message.clientHeight ? 0 : -1;
  };
  if (message && 'ResizeObserver' in window) new ResizeObserver(updateTabStop).observe(message);
  const start = () => {
    clearTimeout(timer);
    if (shown && held === 0) timer = window.setTimeout(expire, seconds * 1000);
  };
  const hold = (on: boolean) => {
    held = Math.max(0, held + (on ? 1 : -1));
    if (held > 0) clearTimeout(timer);
    else start();
  };
  bar.addEventListener('focusin', (event) => {
    const from = event.relatedTarget;
    if (from instanceof HTMLElement && !bar.contains(from)) returnTo = from;
    if (!from || !bar.contains(from as Node)) hold(true);
  });
  bar.addEventListener('focusout', (event) => {
    if (!bar.contains(event.relatedTarget as Node | null)) hold(false);
  });
  bar.addEventListener('pointerenter', () => hold(true));
  bar.addEventListener('pointerleave', () => hold(false));
  bar.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('button')) tap();
  });
  return {
    show(offer: object | null): void {
      const hadFocus = bar.contains(document.activeElement);
      bar.hidden = offer === null;
      stack.dataset.undo = offer ? 'on' : 'off';
      if (offer === null) held = 0;
      if (offer === null && hadFocus) {
        const main = document.querySelector<HTMLElement>('main');
        const target = returnTo?.isConnected && returnTo.getClientRects().length ? returnTo : main;
        if (target === main) main?.setAttribute('tabindex', '-1');
        target?.focus({ preventScroll: true });
      }
      if (offer === shown) return;
      shown = offer;
      if (offer && message) {
        message.scrollTop = 0;
        updateTabStop();
        if (live) live.textContent = message.textContent;
      }
      if (!offer) returnTo = null;
      start();
    },
  };
}
