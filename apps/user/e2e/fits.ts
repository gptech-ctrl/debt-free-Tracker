import { expect, type Locator } from '@playwright/test';

/**
 * Nothing in `scope` pokes out past the screen or its own box, no button label wraps, and no
 * short name is cut down to "…". Returns the problems found so a test can show them.
 */
export async function layoutProblems(scope: Locator): Promise<string[]> {
  return scope.evaluateAll((roots) => {
    const out: string[] = [];
    const vw = document.documentElement.clientWidth;
    const name = (e: Element) =>
      `${e.tagName.toLowerCase()} "${(e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
    // Each piece of text in the box: how wide it is, how many lines it shows on, and how many
    // it may take when the page sets that on purpose (a name clamped to two lines).
    const pieces = (e: Element) => {
      const out: { width: number; lines: number; clamp: number }[] = [];
      const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const text = n.textContent?.trim();
        if (!text || !n.parentElement) continue;
        const box = n.parentElement.getBoundingClientRect();
        const r = document.createRange();
        r.selectNodeContents(n);
        // Lines clipped away by the clamp are not shown.
        const tops = [...r.getClientRects()].filter(
          (x) => x.width > 1 && x.top >= box.top - 1 && x.bottom <= box.bottom + 1,
        );
        const c = parseInt(getComputedStyle(n.parentElement).webkitLineClamp, 10);
        out.push({
          // Its width laid out on one line.
          width: tops.reduce((sum, x) => sum + x.width, 0),
          lines: new Set(tops.map((x) => Math.round(x.top / 6))).size,
          clamp: Number.isNaN(c) ? 0 : c,
        });
      }
      return out;
    };
    // Inside a box that scrolls sideways on purpose (wide tables).
    const scrolls = (e: Element) => {
      for (let a = e.parentElement; a; a = a.parentElement) {
        const o = getComputedStyle(a).overflowX;
        if (o === 'auto' || o === 'scroll') return true;
      }
      return false;
    };
    const srOnly = (e: HTMLElement) => {
      const cs = getComputedStyle(e);
      return cs.clip !== 'auto' && cs.position === 'absolute';
    };
    for (const root of roots)
      for (const e of [root, ...root.querySelectorAll('*')]) {
        const el = e as HTMLElement;
        if (!el.getClientRects().length) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || (cs.position === 'fixed' && el !== root)) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (srOnly(el)) continue;
        if ((r.left < -1 || r.right > vw + 1) && !scrolls(el)) out.push(`off screen: ${name(el)}`);
        if (el.scrollWidth > el.clientWidth + 1 && ['hidden', 'clip'].includes(cs.overflowX))
          if (
            !(
              el instanceof HTMLInputElement ||
              el instanceof HTMLSelectElement ||
              el instanceof HTMLTextAreaElement
            ) &&
            cs.textOverflow !== 'ellipsis'
          )
            out.push(`cut off: ${name(el)}`);
        const buttonish =
          el.tagName === 'BUTTON' ||
          el.getAttribute('role') === 'button' ||
          (el.tagName === 'A' && cs.display !== 'inline');
        // A button's one short label (one that fits on a phone line, 150px) stays on one line. In
        // a row or card with a name and a line under it, no short piece takes more than two lines.
        // Longer text (FAQ questions, long Malayalam labels) wraps as text does.
        const ps = buttonish ? pieces(el) : [];
        // A tile with an icon over its name (a picker) may give the name two lines.
        const tile =
          buttonish && !!el.querySelector('svg') && el.getBoundingClientRect().height >= 64;
        if (
          ps.some(
            (p) => p.width <= 150 && p.lines > (p.clamp || (ps.length === 1 && !tile ? 1 : 2)),
          )
        )
          out.push(`label wraps: ${name(el)}`);
        // A short name cut down to "Phone…" because the row has no room for it.
        if (
          cs.textOverflow === 'ellipsis' &&
          el.scrollWidth > el.clientWidth + 1 &&
          (el.textContent ?? '').trim().length <= 16
        )
          out.push(`name cut short: ${name(el)}`);
      }
    return out;
  });
}

export async function expectFits(scope: Locator) {
  expect(await layoutProblems(scope)).toEqual([]);
}

/**
 * Pieces of text that sit on top of each other where the user can see them (a switch drawn over
 * its label). Only what is on screen now is checked; scroll and call again for the rest.
 */
export async function overlaps(scope: Locator): Promise<string[]> {
  return scope.evaluate((root) => {
    const boxes: { text: string; r: DOMRect; node: Node }[] = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const text = n.textContent?.trim();
      const owner = n.parentElement;
      if (!text || !owner) continue;
      // Words only screen readers get (clipped to nothing) are not on screen.
      const cs = getComputedStyle(owner);
      const box = owner.getBoundingClientRect();
      if ((cs.clip !== 'auto' && cs.position === 'absolute') || box.width <= 2 || box.height <= 2)
        continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (r.width < 2 || r.height < 2) continue;
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
        const top = document.elementFromPoint(x, y);
        // Hidden under a sheet or the menu: not what the user sees.
        if (!top || !(top === owner || owner.contains(top))) continue;
        // Notices that float over the page (toasts, the offline banner) are a layer of their own.
        let floating = false;
        for (let a: Element | null = owner; a && a !== root; a = a.parentElement)
          if (['fixed', 'sticky'].includes(getComputedStyle(a).position)) floating = true;
        if (floating) continue;
        boxes.push({ text: text.slice(0, 30), r, node: n });
      }
    }
    const out: string[] = [];
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        if (a.node === b.node) continue;
        const dx = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const dy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        // Line boxes of big type reach past the letters, so a small touch is not an overlap.
        const h = Math.min(a.r.height, b.r.height);
        if (dx > 3 && dy > h * 0.4) out.push(`overlaps: "${a.text}" and "${b.text}"`);
      }
    return [...new Set(out)];
  });
}
