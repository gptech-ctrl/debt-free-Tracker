import { useEffect, useRef, useState, type RefObject } from 'react';

const query = '(prefers-reduced-motion: reduce)';

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(query).matches;
}

/** True when the user asked for less motion; updates live. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(query);
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

/**
 * Count a number up from 0 over 750ms (ease-out cubic) the first time it is shown (§5.4).
 * Later value changes jump straight to the new value, so data updates don't re-animate.
 */
export function useCountUp(value: number, duration = 750): number {
  const [shown, setShown] = useState(() => (prefersReducedMotion() || !(value > 0) ? value : 0));
  const done = useRef(false);
  useEffect(() => {
    if (
      done.current ||
      prefersReducedMotion() ||
      !(value > 0) ||
      typeof requestAnimationFrame === 'undefined'
    ) {
      done.current = true;
      setShown(value);
      return;
    }
    done.current = true;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / duration);
      setShown(value * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      // Interrupted (StrictMode remount or a new value mid-way): let the next run animate.
      done.current = false;
    };
  }, [value, duration]);
  return shown;
}

/** Escape handlers of the open dialogs, oldest first: only the last one (the topmost) runs. */
const escapeStack: { current: () => void }[] = [];
const onEscapeKey = (e: KeyboardEvent) => {
  if (e.key === 'Escape') escapeStack[escapeStack.length - 1]?.current();
};

/** Call `fn` when Escape is pressed while `active` and no later-opened dialog is above it. */
export function useEscape(active: boolean, fn: () => void): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    if (!escapeStack.length) document.addEventListener('keydown', onEscapeKey);
    escapeStack.push(ref);
    return () => {
      escapeStack.splice(escapeStack.indexOf(ref), 1);
      if (!escapeStack.length) document.removeEventListener('keydown', onEscapeKey);
    };
  }, [active]);
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * While open: focus the first field (or first control), keep Tab inside the container,
 * lock page scroll, and restore focus to the opener when closed.
 */
export function useDialogFocus(
  open: boolean,
  container: RefObject<HTMLElement | null>,
  prefer = 'input,select,textarea',
): void {
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const el = container.current;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = setTimeout(() => {
      // Don't pull focus back if the user (or autofill) is already in a field.
      if (el && el.contains(document.activeElement)) return;
      const first =
        el?.querySelector<HTMLElement>(prefer) ??
        el?.querySelector<HTMLElement>(`${FOCUSABLE}:not([data-close])`);
      (first ?? el)?.focus();
    }, 30);
    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (x) => x.offsetParent !== null || x === document.activeElement,
      );
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', trap);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', trap);
      document.body.style.overflow = prevOverflow;
      opener?.focus?.();
    };
  }, [open, container, prefer]);
}
