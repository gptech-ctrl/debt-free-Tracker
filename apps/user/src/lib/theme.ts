export type Theme = 'system' | 'light' | 'dark';

const KEY = 'dft.theme';

export function readTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === 'light' || t === 'dark' ? t : 'system';
  } catch {
    return 'system';
  }
}

/** Fix the app to light or dark, or let it follow the phone. Kept on this device. */
export function applyTheme(t: Theme): void {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    // Still applied for this visit.
  }
  const root = document.documentElement;
  if (t === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', t);
  // The phone's status bar follows the hero.
  const dark =
    t === 'dark' || (t === 'system' && matchMedia?.('(prefers-color-scheme: dark)').matches);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#1a2558' : '#0a1233');
}
