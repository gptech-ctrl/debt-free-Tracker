/** What the text read from a photo says (spec 2026-12-29, decision 11). Pure; nothing is kept. */
import type { Fuel, Stage } from './garage.ts';

const lines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

/** Day-month-year, as written in India; an impossible date is dropped. */
function isoDate(s: string | undefined): string | undefined {
  const m = s?.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})/);
  if (!m) return;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3]!.length === 2 ? `20${m[3]}` : m[3])];
  const at = new Date(y, mo - 1, d);
  if (at.getMonth() !== mo - 1 || at.getDate() !== d) return;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Only the values that were found. */
const found = <T extends object>(o: T): Partial<T> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

const money = (s: string) =>
  [...s.matchAll(/\d[\d,]*(?:\.\d{1,2})?/g)].map((m) => Number(m[0].replace(/,/g, '')));

export function readBill(text: string) {
  const all = lines(text);
  // The grand total first, then any "total" that isn't a part of it.
  const totalLine =
    all.find((l) => /grand\s*total|net\s*(amount|payable)|amount\s*payable/i.test(l)) ??
    [...all].reverse().find((l) => /total/i.test(l) && !/sub\s*total/i.test(l));
  const amount = totalLine ? money(totalLine).at(-1) : undefined;
  return found({
    merchant: all.find((l) => /[a-z]{3}/i.test(l) && !/invoice|bill|receipt|date/i.test(l)),
    invoiceNo: text.match(
      /(?:inv(?:oice)?|bill)\s*(?:no|#)\.?\s*[:#-]?\s*([A-Z0-9/-]*\d[A-Z0-9/-]*)/i,
    )?.[1],
    date: all.map(isoDate).find(Boolean),
    amount: amount && amount > 0 ? amount : undefined,
  });
}

const regNo = (text: string) =>
  text
    .toUpperCase()
    .match(/\b[A-Z]{2}[ -]?\d{1,2}[ -]?[A-Z]{1,3}[ -]?\d{4}\b/)?.[0]
    .replace(/[ -]/g, '');

export function readPucc(text: string) {
  const all = lines(text);
  const near = (re: RegExp) => isoDate(all.find((l) => re.test(l) && /\d/.test(l)));
  const fuel = text.match(/\b(petrol|diesel|cng|electric|hybrid)\b/i)?.[1]?.toLowerCase();
  return found({
    regNo: regNo(text),
    certNo: text.match(
      /(?:certificate|cert\.?)\s*(?:sl\.?)?\s*(?:no|number)\.?\s*[:#-]?\s*([A-Z0-9/-]{5,})/i,
    )?.[1],
    testedOn: near(/date of test|test(ed)? date|date:/i),
    expiresOn: near(/valid|expir/i),
    stage: (/(bs|bharat stage)\s*-?\s*(vi|6)/i.test(text)
      ? 'bs6'
      : /(bs|bharat stage)\s*-?\s*(iv|4)/i.test(text)
        ? 'bs4'
        : undefined) as Stage | undefined,
    fuel: (fuel === 'electric' ? 'ev' : fuel) as Fuel | undefined,
  });
}

export function readRc(text: string) {
  const after = (re: RegExp) => text.match(re)?.[1]?.trim();
  return found({
    regNo: regNo(text),
    maker: after(/maker(?:'s)?(?: name)?\s*[:-]?\s+([^\n]{2,40})/i),
    model: after(/model(?: name)?\s*[:-]?\s+([^\n]{2,40})/i),
  });
}

const BANKS: [RegExp, string][] = [
  [/hdfc/i, 'HDFC Bank'],
  [/icici/i, 'ICICI Bank'],
  [/state bank|\bsbi\b/i, 'SBI'],
  [/axis/i, 'Axis Bank'],
  [/kotak/i, 'Kotak Bank'],
  [/federal/i, 'Federal Bank'],
  [/canara/i, 'Canara Bank'],
  [/south indian/i, 'South Indian Bank'],
  [/indusind/i, 'IndusInd Bank'],
  [/yes\s*bank/i, 'Yes Bank'],
  [/idfc/i, 'IDFC FIRST Bank'],
  [/bank of baroda/i, 'Bank of Baroda'],
  [/punjab national/i, 'PNB'],
  [/american express|amex/i, 'American Express'],
];
const CARD_WORDS =
  /regalia|millennia|platinum|signature|titanium|rupay|coral|rubyx|amazon|flipkart|simplyclick|ace\b|neo\b|infinia/i;

/** Only the bank, a name for the card and its last four digits leave this function. */
export function readCard(text: string) {
  const bank = BANKS.find(([re]) => re.test(text))?.[1];
  const digits = text.match(/(?:\d[ -]?){12,18}\d/)?.[0].replace(/\D/g, '');
  const product = text.match(CARD_WORDS)?.[0];
  const title = product && product[0]!.toUpperCase() + product.slice(1).toLowerCase();
  return found({
    bank,
    nickname: [bank, title].filter(Boolean).join(' ') || undefined,
    last4: digits?.slice(-4),
  });
}
