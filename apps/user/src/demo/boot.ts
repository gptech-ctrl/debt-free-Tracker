// Demo build only (vite --mode demo). Serves the whole Supabase API from an in-memory fake
// in the browser, so both apps run with no backend. State is kept in localStorage, which the
// user app and the admin app share when served from one origin.
import { FakeSupabase, type FakeState, type Route } from '../../e2e/fake-supabase';

const KEY = 'dft.demo.state';
export const DEMO_PASSWORD = 'Demo@2026';
export const DEMO_ACCOUNTS = [
  { email: 'asha@demo.in', role: 'User', note: 'empty account: try “Load sample data”' },
  { email: 'admin@demo.in', role: 'Admin', note: 'opens the admin console' },
];

function seed(sb: FakeSupabase) {
  const people: [string, string, string, number, string, 'user' | 'admin'][] = [
    ['admin@demo.in', 'Anand GP', '9847000001', 1500000, '1988-06-12', 'admin'],
    ['asha@demo.in', 'Asha Menon', '9847000002', 900000, '1992-03-08', 'user'],
    ['ravi@demo.in', 'Ravi Nair', '9847000003', 1800000, '1985-11-21', 'user'],
    ['meera@demo.in', 'Meera Pillai', '9847000004', 480000, '1999-01-30', 'user'],
  ];
  for (const [email, fullName, phone, annualIncome, dob, role] of people)
    sb.addUser({ email, password: DEMO_PASSWORD, fullName, phone, annualIncome, dob, role });
  const ravi = sb.users[2]!;
  const meera = sb.users[3]!;
  const debt = (id: string, userId: string, f: Record<string, unknown>) => ({
    id,
    user_id: userId,
    sub_type: null,
    lender: null,
    original_amount: null,
    interest_rate: 0,
    emi: null,
    tenure_months: null,
    due_day: null,
    monthly_interest: null,
    renewal_date: null,
    credit_limit: null,
    min_due: null,
    instalment: null,
    total_months: null,
    months_paid: null,
    chitty_value: null,
    prize_taken: null,
    due_date: null,
    notes: null,
    closed: false,
    closed_at: null,
    is_sample: false,
    split_group_id: null,
    created_at: '2026-01-05T00:00:00Z',
    updated_at: '2026-01-05T00:00:00Z',
    ...f,
  });
  sb.rows('debts').push(
    debt('d0000000-0000-4000-8000-000000000001', ravi.id, {
      type: 'loan',
      name: 'SBI home loan',
      lender: 'SBI',
      balance: 3200000,
      original_amount: 4000000,
      interest_rate: 8.6,
      emi: 38000,
      due_day: 5,
    }),
    debt('d0000000-0000-4000-8000-000000000002', meera.id, {
      type: 'card',
      name: 'HDFC card',
      lender: 'HDFC',
      balance: 42000,
      credit_limit: 60000,
      interest_rate: 42,
      min_due: 2100,
      due_day: 18,
    }),
  );
}

/** Rows the real database creates with triggers. */
function backfill(sb: FakeSupabase) {
  const settings = sb.rows('user_settings');
  for (const u of sb.users)
    if (u.confirmed && !settings.some((s) => s.user_id === u.id))
      settings.push({ user_id: u.id, strategy: 'avalanche', extra_monthly: 0 });
}

function load(): FakeSupabase {
  const sb = new FakeSupabase();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) sb.restore(JSON.parse(raw) as FakeState);
    else seed(sb);
  } catch {
    seed(sb);
  }
  backfill(sb);
  return sb;
}

function sync(sb: FakeSupabase) {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) sb.restore(JSON.parse(raw) as FakeState);
  } catch {
    /* keep the in-memory state */
  }
}

function save(sb: FakeSupabase) {
  backfill(sb);
  try {
    localStorage.setItem(KEY, JSON.stringify(sb.snapshot()));
  } catch {
    /* storage full or blocked: the demo still runs, it just won't survive a reload */
  }
}

export function resetDemo() {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem('dft.user.auth');
    localStorage.removeItem('dft.admin.auth');
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  location.reload();
}

export function bootDemo(): FakeSupabase {
  const sb = load();
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    if (!req.url.startsWith('http://supabase.test')) return realFetch(input, init);
    const text = req.method === 'GET' || req.method === 'HEAD' ? '' : await req.clone().text();
    const headers: Record<string, string> = {};
    req.headers.forEach((v, k) => (headers[k] = v));
    return new Promise<Response>((resolve) => {
      const route: Route = {
        request: () => ({
          url: () => req.url,
          method: () => req.method,
          headers: () => headers,
          postDataJSON: () => (text ? (JSON.parse(text) as unknown) : null),
        }),
        fulfill: async (r) => {
          const h = new Headers(r.headers);
          if (r.contentType) h.set('content-type', r.contentType);
          const empty = r.status === 204 || r.status === 304;
          resolve(new Response(empty ? null : (r.body ?? ''), { status: r.status, headers: h }));
        },
      };
      // A tiny delay so loading states show, as they would on a real network.
      setTimeout(() => {
        sync(sb); // another tab (user app / admin app) may have changed the data
        void sb
          .handle(route)
          .catch((e: unknown) =>
            route.fulfill({
              status: 500,
              contentType: 'application/json',
              body: JSON.stringify({ message: String(e) }),
            }),
          )
          .finally(() => {
            save(sb);
            renderPanel(sb);
          });
      }, 120);
    });
  };
  // Realtime has no server in the demo: keep its socket quiet instead of failing and retrying.
  const RealWS = window.WebSocket;
  window.WebSocket = new Proxy(RealWS, {
    construct(target, args: [string | URL, (string | string[])?]) {
      if (String(args[0]).includes('supabase.test'))
        return new SilentSocket() as unknown as WebSocket;
      return new target(...args);
    },
  });
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', () => renderPanel(sb));
  else renderPanel(sb);
  return sb;
}

/** A WebSocket that never connects or errors. */
class SilentSocket extends EventTarget {
  readyState = 0;
  binaryType = 'blob';
  onopen = null;
  onclose = null;
  onerror = null;
  onmessage = null;
  send() {}
  close() {
    this.readyState = 3;
  }
}

// ---------------------------------------------------------------- demo panel
let open = false;
let armed = false;
const inAdmin = () => /\/admin\//.test(location.pathname);
function renderPanel(sb: FakeSupabase) {
  let el = document.getElementById('dft-demo');
  if (!el) {
    el = document.createElement('div');
    el.id = 'dft-demo';
    el.setAttribute('role', 'complementary');
    el.setAttribute('aria-label', 'Demo controls');
    document.body.appendChild(el);
    const css = document.createElement('style');
    css.textContent = `#dft-demo{position:fixed;left:6px;bottom:80px;z-index:2147483000;font:13px/1.45 system-ui,sans-serif;color:#1a1a2e}
#dft-demo .pill{background:#f0a93b;color:#1a1a2e;border:0;border-radius:999px;padding:3px 9px;font-size:11px;font-weight:700;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.2)}
#dft-demo .pill[aria-expanded='false']{opacity:.55}#dft-demo .pill:hover,#dft-demo .pill:focus-visible{opacity:1}
#dft-demo .box{margin-top:8px;width:290px;background:#fffdf7;border:2px solid #f0a93b;border-radius:12px;padding:12px 14px;box-shadow:0 6px 24px rgba(0,0,0,.2)}
#dft-demo a{color:#0a1233;font-weight:600}#dft-demo h4{margin:0 0 6px;font-size:14px}#dft-demo p{margin:4px 0}#dft-demo code{background:#f4efe2;padding:1px 4px;border-radius:4px}
#dft-demo .reset{margin-top:8px;background:#fff;border:1px solid #c4261c;color:#c4261c;border-radius:8px;padding:4px 10px;cursor:pointer}
@media (min-width:900px){#dft-demo{bottom:16px}}`;
    document.head.appendChild(css);
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('.pill')) {
        open = !open;
        armed = false;
        renderPanel(sb);
      } else if (t.closest('.reset')) {
        // Two taps, as in the app (hosted pages block confirm dialogs).
        if (armed) resetDemo();
        else {
          armed = true;
          t.textContent = 'Tap again to erase all demo data';
        }
      }
    });
  }
  const codes = [...sb.codes]
    .map(([email, code]) => `<p>${esc(email)}: <code>${code}</code></p>`)
    .join('');
  el.innerHTML =
    `<button type="button" class="pill" aria-expanded="${open}">DEMO ${open ? '▾' : '▸'}</button>` +
    (open
      ? `<div class="box"><h4>Demo mode: no real backend</h4>
<p>Everything runs in this browser and is saved on this device.</p>
<p><b>Accounts</b> (password <code>${DEMO_PASSWORD}</code>):</p>
${DEMO_ACCOUNTS.map((a) => `<p>${a.role}: <code>${a.email}</code><br><small>${a.note}</small></p>`).join('')}
<p><b>Demo inbox</b> (emailed codes):</p>${codes || '<p><small>No codes yet. Sign up or reset a password.</small></p>'}
<p><small>Sign-up code is always 123456 (resend 654321, reset 222333).</small></p>
<p><b>Switch app:</b> ${inAdmin() ? '<a href="../index.html">User app</a> · <b>Admin console</b>' : '<b>User app</b> · <a href="./admin/index.html">Admin console</a>'}</p>
<button type="button" class="reset">Reset demo</button></div>`
      : '');
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
