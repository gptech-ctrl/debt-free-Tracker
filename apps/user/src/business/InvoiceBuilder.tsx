import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { invoiceTotals, startOfDay, toLocalISODate, type InvoiceData, type Stamp } from '@dft/core';
import {
  businessKey,
  fetchInvoiceData,
  type OpPayloads,
  type OrderRecord,
  type ProjectRecord,
} from '@dft/api';
import type { Key } from '@dft/i18n';
import {
  Button,
  ButtonRow,
  ChipGroup,
  ConfirmButton,
  EmptyState,
  Field,
  FieldGrid,
  OptionCard,
  Sheet,
  Skeleton,
  Switch,
  useToast,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { newId } from '../sync/ids';
import { formatMoney } from '../lib/money';
import { useSync } from '../sync/SyncProvider';
import { useBizActions } from './data';
import { drawPage, invoiceMoney, invoicePages } from './invoiceCanvas';
import { imageToDataUrl, IMAGE_TYPES } from './images';
import { buildPdf, canShareFiles, pdfName, saveFile, shareFile, whatsappUrl } from './share';
import styles from './business.module.css';

const db = () => supabase!;
const TITLES = ['INVOICE', 'BILL OF SUPPLY', 'RECEIPT'];
const enDate = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(iso + 'T00:00'),
  );

const lastTaxPct = (p: ProjectRecord) =>
  p.row.gst_on
    ? Number(
        [...p.invoices]
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .find((x) => x.show?.tax && Number(x.taxPct) > 0)?.taxPct ?? 0,
      )
    : 0;

/** A new invoice or receipt filled from the project's business details and the order (§6.4). */
function fromOrder(
  p: ProjectRecord,
  o: OrderRecord,
  kind: 'invoice' | 'receipt',
  paymentId: string | null,
): InvoiceData {
  const b = p.business;
  const sorted = [...o.payments].sort(
    (x, y) => x.paid_on.localeCompare(y.paid_on) || x.created_at.localeCompare(y.created_at),
  );
  // A receipt for one payment lists the payments up to it, so the balance is as of that day.
  const upTo = paymentId ? sorted.findIndex((x) => x.id === paymentId) : -1;
  const pays = upTo >= 0 ? sorted.slice(0, upTo + 1) : sorted;
  const d: InvoiceData = {
    kind,
    title: kind === 'receipt' ? 'RECEIPT' : 'INVOICE',
    showNumber: true,
    number: null,
    date: toLocalISODate(startOfDay()),
    due: null,
    business: {
      name: b.name,
      address: b.address,
      phone: b.phone,
      email: b.email,
      logo: b.logo,
      bank: { ...b.bank },
      upi: { ...b.upi },
      signature: { ...b.signature },
    },
    billTo: {
      name: o.customer_name,
      address: o.customer_address ?? '',
      phone: o.customer_phone ?? '',
      email: o.customer_email ?? '',
    },
    // Name, quantity and price only: costs never go on an invoice.
    items: o.lines.map((l) => ({ name: l.name, qty: Number(l.qty), price: Number(l.unit_price) })),
    discount: Number(o.discount),
    delivery: Number(o.delivery_charge),
    // A GST project starts with tax on, at the rate of its latest taxed invoice.
    taxPct: lastTaxPct(p),
    show: {
      tax: !!p.row.gst_on,
      discount: Number(o.discount) > 0,
      delivery: Number(o.delivery_charge) > 0,
      advance: kind === 'receipt' || pays.length > 0,
      notes: !!b.notes,
    },
    payments: pays.map((x) => ({ date: enDate(x.paid_on), amount: Number(x.amount) })),
    stamp: 'none',
    notes: b.notes,
    currency: p.row.currency || 'INR',
  };
  d.stamp = kind === 'receipt' ? 'paid' : invoiceTotals(d).stamp;
  return d;
}

// ---------------------------------------------------------------- preview
function Preview({ data, label }: { data: InvoiceData; label: string }) {
  const { t } = useI18n();
  const [pages, setPages] = useState(() => invoicePages(data));
  useEffect(() => {
    const id = setTimeout(() => setPages(invoicePages(data)), 200);
    return () => clearTimeout(id);
  }, [data]);
  return (
    <div className={styles.preview} role="img" aria-label={label}>
      {pages.map((ops, i) => (
        <PageCanvas key={i} ops={ops} label={t('bz_page_n', { n: i + 1 })} />
      ))}
    </div>
  );
}

function PageCanvas({ ops, label }: { ops: Parameters<typeof drawPage>[1]; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current)
      void drawPage(ref.current, ops, Math.min(2.5, (window.devicePixelRatio || 1) * 1.2));
  }, [ops]);
  return <canvas ref={ref} className={styles.page} aria-label={label} />;
}

// ---------------------------------------------------------------- share
function ShareMenu({ data, onClose }: { data: InvoiceData; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const sys = canShareFiles();
  const tot = invoiceTotals(data);
  const biz = data.business.name;
  const msg =
    data.kind === 'receipt'
      ? t('bz_wa_receipt', { name: data.billTo.name, biz })
      : t('bz_wa_invoice', {
          name: data.billTo.name,
          biz,
          amt: invoiceMoney(data.currency)(tot.due),
        });
  // The PDF is made as soon as the menu opens, so a tap can share it at once.
  const [file, setFile] = useState<File | null>(null);
  useEffect(() => {
    let live = true;
    buildPdf(data, pdfName(data)).then(
      (f) => live && setFile(f),
      () => {
        if (!live) return;
        toast.show(t('bz_pdf_fail'));
        onClose();
      },
    );
    return () => {
      live = false;
    };
    // The menu is opened for one invoice; rebuild only if that invoice changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  const busy = !file;
  function go(how: 'sys' | 'wa' | 'save') {
    if (!file) return;
    if (how === 'save') saveFile(file);
    else if (how === 'sys' || sys)
      void shareFile(file, msg).then((r) => r === 'fail' && toast.show(t('bz_share_fail')));
    else {
      saveFile(file);
      window.open(
        whatsappUrl(data.billTo.phone, msg) ?? `https://wa.me/?text=${encodeURIComponent(msg)}`,
        '_blank',
        'noopener',
      );
    }
    onClose();
  }
  return (
    <Sheet open onClose={onClose} title={t('bz_share_btn')} closeLabel={t('close')}>
      {busy && (
        <p role="status" className="small muted">
          {t('bz_building')}
        </p>
      )}
      <div style={{ display: 'grid', gap: 10 }}>
        {sys && (
          <OptionCard
            pressed={false}
            title={t('bz_share_sys')}
            description={t('bz_share_sys_p')}
            disabled={busy}
            onClick={() => go('sys')}
          />
        )}
        <OptionCard
          pressed={false}
          title={t('bz_share_wa')}
          description={t(sys ? 'bz_share_wa_p' : 'bz_share_wa_p2')}
          disabled={busy}
          onClick={() => go('wa')}
        />
        <OptionCard
          pressed={false}
          title={t('bz_share_save')}
          description={t('bz_share_save_p')}
          disabled={busy}
          onClick={() => go('save')}
        />
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- builder
function Section({
  title,
  children,
  open,
}: {
  title: string;
  children: ReactNode;
  open?: boolean;
}) {
  return (
    <details className={styles.acc} open={open}>
      <summary>{title}</summary>
      <div className={styles.accBody}>{children}</div>
    </details>
  );
}

function ImagePick({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  return (
    <Field label={label}>
      <div className={styles.imgRow}>
        {value && <img src={value} alt="" className={styles.thumb} />}
        <input
          type="file"
          accept={IMAGE_TYPES.join(',')}
          aria-label={label}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            imageToDataUrl(f).then(onChange, () => toast.show(t('bz_img_bad')));
          }}
        />
        {value && (
          <Button type="button" size="sm" onClick={() => onChange(null)}>
            {t('bz_remove')}
          </Button>
        )}
      </div>
    </Field>
  );
}

export function InvoiceBuilder({ p }: { p: ProjectRecord }) {
  const { orderId } = useParams();
  const [sp] = useSearchParams();
  const { t } = useI18n();
  const from = sp.get('from');
  const src = useQuery({
    queryKey: ['bpt-invoice', from],
    queryFn: () => fetchInvoiceData(db(), from!),
    enabled: !!from && !!supabase,
  });
  const o = p.orders.find((x) => x.id === orderId);
  if (!o)
    return (
      <EmptyState
        title={t('bz_not_found')}
        actions={<Link to={`/business/${p.id}/orders`}>‹ {t('bz_back_orders')}</Link>}
      />
    );
  if (from && !src.data) return <Skeleton label={t('loading')} />;
  const kind = sp.get('kind') === 'receipt' ? 'receipt' : 'invoice';
  const payment = sp.get('payment');
  const old = from ? p.invoices.find((x) => x.id === from) : undefined;
  const init = src.data
    ? { ...src.data, business: { ...src.data.business } }
    : fromOrder(p, o, kind, payment);
  return (
    <Editor
      key={`${orderId}:${kind}:${payment}:${from}`}
      p={p}
      o={o}
      init={init}
      paymentId={old?.payment_id ?? payment}
      replaces={old && !old.replaced_by ? old : undefined}
    />
  );
}

function Editor({
  p,
  o,
  init,
  paymentId,
  replaces,
}: {
  p: ProjectRecord;
  o: OrderRecord;
  init: InvoiceData;
  paymentId: string | null;
  replaces?: { id: string; number: string | null };
}) {
  const { t } = useI18n();
  const toast = useToast();
  const nav = useNavigate();
  const act = useBizActions();
  // The shared business details' version when the builder opened: a partner's change meanwhile
  // is a clash, not overwritten.
  const [bizStart] = useState(() => act.startOf(businessKey(p.id), p.businessAt));
  const [d, setD] = useState<InvoiceData>(init);
  const [num, setNum] = useState(replaces?.number ?? '');
  const [pane, setPane] = useState<'edit' | 'preview'>('edit');
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<InvoiceData>) => setD((x) => ({ ...x, ...patch }));
  const setB = (patch: Partial<InvoiceData['business']>) =>
    setD((x) => ({ ...x, business: { ...x.business, ...patch } }));
  const setBill = (patch: Partial<InvoiceData['billTo']>) =>
    setD((x) => ({ ...x, billTo: { ...x.billTo, ...patch } }));
  const setShow = (patch: Partial<InvoiceData['show']>) =>
    setD((x) => ({ ...x, show: { ...x.show, ...patch } }));
  const setItem = (i: number, patch: Partial<InvoiceData['items'][number]>) =>
    setD((x) => ({ ...x, items: x.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) }));
  const tot = invoiceTotals(d);
  const preview = { ...d, number: d.showNumber ? num.trim() || null : null };

  // Saved on the phone at once; the number is given when it syncs (unless one was typed).
  async function save() {
    setBusy(true);
    const biz = { ...p.business, ...d.business };
    const id = newId();
    const typed = d.showNumber && !replaces ? num.trim() : '';
    const ok =
      (JSON.stringify(biz) === JSON.stringify(p.business) ||
        (await act.saveBusiness(p, biz, bizStart))) &&
      (await act.saveInvoice(
        p,
        {
          projectId: p.id,
          orderId: o.id,
          paymentId,
          kind: d.kind,
          number: typed,
          data: { ...d, number: null },
          replaces: replaces?.id ?? null,
          id,
        },
        `${t(d.kind === 'receipt' ? 'bz_rcpt_h' : 'bz_inv_h')} · ${o.customer_name}`,
      ));
    setBusy(false);
    if (!ok) return;
    const number = typed || replaces?.number;
    toast.show(number ? t('bz_saved_as', { number }) : t('bz_saved'));
    nav(`/business/${p.id}/doc/${id}`, { replace: true });
  }

  const isRcpt = d.kind === 'receipt';
  return (
    <>
      <Link to={`/business/${p.id}/orders`} className={styles.back}>
        ‹ {t('bz_back_orders')}
      </Link>
      <div className={styles.otop} style={{ alignItems: 'center', marginBottom: 10 }}>
        <h2 style={{ margin: 0 }}>{t(isRcpt ? 'bz_rcpt_h' : 'bz_inv_h')}</h2>
        <div className={styles.actions}>
          <Button variant="primary" disabled={busy || p.closed} onClick={() => void save()}>
            {t('bz_save_inv')}
          </Button>
          <Button onClick={() => setShare(true)}>{t('bz_share_btn')}</Button>
        </div>
      </div>
      <ChipGroup
        className={styles.paneTabs}
        label={t(isRcpt ? 'bz_rcpt_h' : 'bz_inv_h')}
        value={pane}
        onChange={setPane}
        options={[
          { value: 'edit', label: t('bz_edit_tab') },
          { value: 'preview', label: t('bz_preview_tab') },
        ]}
      />
      <div className={styles.builder}>
        <div className={styles.pane} data-off={pane !== 'edit' || undefined}>
          <Section title={t('bz_your_biz')} open>
            <p className="small muted" style={{ marginTop: 0 }}>
              {t('bz_shared_hint')}
            </p>
            <ImagePick
              label={t('bz_logo')}
              value={d.business.logo}
              onChange={(logo) => setB({ logo })}
            />
            <FieldGrid>
              <Field label={t('bz_biz_name')}>
                <input
                  placeholder={t('bz_ph_biz')}
                  type="text"
                  maxLength={80}
                  value={d.business.name}
                  onChange={(e) => setB({ name: e.target.value })}
                />
              </Field>
              <Field label={t('bz_phone')}>
                <input
                  placeholder={t('bz_ph_phone')}
                  type="tel"
                  maxLength={20}
                  aria-label={t('bz_biz_phone')}
                  value={d.business.phone}
                  onChange={(e) => setB({ phone: e.target.value })}
                />
              </Field>
              <Field label={t('bz_email')}>
                <input
                  placeholder={t('bz_ph_biz_email')}
                  type="email"
                  maxLength={120}
                  aria-label={t('bz_biz_email')}
                  value={d.business.email}
                  onChange={(e) => setB({ email: e.target.value })}
                />
              </Field>
            </FieldGrid>
            <Field label={t('bz_address')}>
              <textarea
                placeholder={t('bz_ph_address')}
                rows={2}
                maxLength={300}
                aria-label={t('bz_biz_address')}
                value={d.business.address}
                onChange={(e) => setB({ address: e.target.value })}
              />
            </Field>
          </Section>
          <Section title={t('bz_bank')}>
            <div className={styles.switchRow}>
              <span>{t('bz_bank')}</span>
              <Switch
                label={t('bz_bank')}
                checked={d.business.bank.on}
                onChange={(on) => setB({ bank: { ...d.business.bank, on } })}
              />
            </div>
            {d.business.bank.on && (
              <FieldGrid>
                {(
                  [
                    ['name', 'bz_acc_name', 'bz_ph_acc_name'],
                    ['account', 'bz_acc_no', 'bz_ph_acc_no'],
                    ['ifsc', 'bz_ifsc', 'bz_ph_ifsc'],
                    ['branch', 'bz_branch', 'bz_ph_branch'],
                  ] as const
                ).map(([k, l, ph]) => (
                  <Field key={k} label={t(l)}>
                    <input
                      type="text"
                      placeholder={t(ph)}
                      maxLength={80}
                      value={d.business.bank[k]}
                      onChange={(e) => setB({ bank: { ...d.business.bank, [k]: e.target.value } })}
                    />
                  </Field>
                ))}
              </FieldGrid>
            )}
          </Section>
          <Section title={t('bz_upi')}>
            <div className={styles.switchRow}>
              <span>{t('bz_upi')}</span>
              <Switch
                label={t('bz_upi')}
                checked={d.business.upi.on}
                onChange={(on) => setB({ upi: { ...d.business.upi, on } })}
              />
            </div>
            {d.business.upi.on && (
              <>
                <ImagePick
                  label={t('bz_upload_qr')}
                  value={d.business.upi.qr}
                  onChange={(qr) => setB({ upi: { ...d.business.upi, qr } })}
                />
                <Field label={t('bz_upi_id')}>
                  <input
                    placeholder={t('bz_ph_upi')}
                    type="text"
                    maxLength={80}
                    value={d.business.upi.id}
                    onChange={(e) => setB({ upi: { ...d.business.upi, id: e.target.value } })}
                  />
                </Field>
              </>
            )}
          </Section>
          <Section title={t('bz_inv_details')} open>
            <FieldGrid>
              <Field label={t('bz_doc_title')}>
                <select value={d.title} onChange={(e) => set({ title: e.target.value })}>
                  {TITLES.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('bz_inv_date')}>
                <input type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} />
              </Field>
              {!isRcpt && (
                <Field label={t('bz_due_date')}>
                  <input
                    type="date"
                    value={d.due ?? ''}
                    onChange={(e) => set({ due: e.target.value || null })}
                  />
                </Field>
              )}
            </FieldGrid>
            <div className={styles.switchRow}>
              <span>{t('bz_show_no')}</span>
              <Switch
                label={t('bz_show_no')}
                checked={d.showNumber}
                onChange={(showNumber) => set({ showNumber })}
              />
            </div>
            {d.showNumber && (
              <Field label={t('bz_inv_no')} hint={replaces ? undefined : t('bz_auto_no')}>
                <input
                  type="text"
                  maxLength={40}
                  value={num}
                  disabled={!!replaces}
                  onChange={(e) => setNum(e.target.value)}
                />
              </Field>
            )}
          </Section>
          <Section title={t('bz_bill_to')} open>
            <p className="small muted" style={{ marginTop: 0 }}>
              {t('bz_from_order')}
            </p>
            <FieldGrid>
              <Field label={t('bz_f_name')}>
                <input
                  placeholder={t('bz_ph_bill_name')}
                  type="text"
                  maxLength={80}
                  aria-label={t('bz_bt_name')}
                  value={d.billTo.name}
                  onChange={(e) => setBill({ name: e.target.value })}
                />
              </Field>
              <Field label={t('bz_phone')}>
                <input
                  placeholder={t('bz_ph_phone')}
                  type="tel"
                  maxLength={20}
                  aria-label={t('bz_bt_phone')}
                  value={d.billTo.phone}
                  onChange={(e) => setBill({ phone: e.target.value })}
                />
              </Field>
              <Field label={t('bz_email')}>
                <input
                  placeholder={t('bz_ph_cust_email')}
                  type="email"
                  maxLength={120}
                  aria-label={t('bz_bt_email')}
                  value={d.billTo.email}
                  onChange={(e) => setBill({ email: e.target.value })}
                />
              </Field>
            </FieldGrid>
            <Field label={t('bz_address')}>
              <textarea
                placeholder={t('bz_ph_address')}
                rows={2}
                maxLength={300}
                aria-label={t('bz_bt_address')}
                value={d.billTo.address}
                onChange={(e) => setBill({ address: e.target.value })}
              />
            </Field>
          </Section>
          <Section title={t('bz_items')} open>
            <div style={{ display: 'grid', gap: 8 }}>
              {d.items.map((it, i) => (
                <div key={i} className={styles.lrow}>
                  <input
                    type="text"
                    maxLength={80}
                    aria-label={t('bz_it_name', { n: i + 1 })}
                    value={it.name}
                    onChange={(e) => setItem(i, { name: e.target.value })}
                  />
                  <input
                    type="number"
                    min={0}
                    step="any"
                    inputMode="decimal"
                    aria-label={t('bz_it_qty', { n: i + 1 })}
                    value={String(it.qty)}
                    onChange={(e) => setItem(i, { qty: Math.max(0, Number(e.target.value) || 0) })}
                  />
                  <input
                    type="number"
                    min={0}
                    step="any"
                    inputMode="decimal"
                    aria-label={t('bz_it_rate', { n: i + 1 })}
                    value={String(it.price)}
                    onChange={(e) =>
                      setItem(i, { price: Math.max(0, Number(e.target.value) || 0) })
                    }
                  />
                  <Button
                    type="button"
                    size="sm"
                    aria-label={t('bz_it_remove', { n: i + 1 })}
                    onClick={() => set({ items: d.items.filter((_, j) => j !== i) })}
                  >
                    ×
                  </Button>
                </div>
              ))}
            </div>
            <Button
              type="button"
              size="sm"
              style={{ marginTop: 8 }}
              onClick={() => set({ items: [...d.items, { name: '', qty: 1, price: 0 }] })}
            >
              {t('bz_add_item')}
            </Button>
          </Section>
          <Section title={t('bz_show_on')}>
            <div className={styles.switchRow}>
              <span>{t('bz_tax_pct')}</span>
              <Switch
                label={t('bz_tax_pct')}
                checked={d.show.tax}
                onChange={(tax) => setShow({ tax })}
              />
            </div>
            {d.show.tax && (
              <Field label={t('bz_tax_pct')}>
                <input
                  placeholder={t('bz_ph_tax')}
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  inputMode="decimal"
                  value={String(d.taxPct)}
                  onChange={(e) =>
                    set({ taxPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })
                  }
                />
              </Field>
            )}
            <div className={styles.switchRow}>
              <span>{t('bz_discount')}</span>
              <Switch
                label={t('bz_discount')}
                checked={d.show.discount}
                onChange={(discount) => setShow({ discount })}
              />
            </div>
            {d.show.discount && (
              <Field label={t('bz_discount')}>
                <input
                  placeholder={t('bz_ph_discount')}
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  value={String(d.discount)}
                  onChange={(e) => set({ discount: Math.max(0, Number(e.target.value) || 0) })}
                />
              </Field>
            )}
            <div className={styles.switchRow}>
              <span>{t('bz_delivery_ch')}</span>
              <Switch
                label={t('bz_delivery_ch')}
                checked={d.show.delivery}
                onChange={(delivery) => setShow({ delivery })}
              />
            </div>
            {d.show.delivery && (
              <Field label={t('bz_delivery_ch')}>
                <input
                  placeholder={t('bz_ph_delivery')}
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  value={String(d.delivery)}
                  onChange={(e) => set({ delivery: Math.max(0, Number(e.target.value) || 0) })}
                />
              </Field>
            )}
            <div className={styles.switchRow}>
              <span>{t('bz_adv_row')}</span>
              <Switch
                label={t('bz_adv_row')}
                checked={d.show.advance}
                onChange={(advance) => setShow({ advance })}
              />
            </div>
            <div className={styles.switchRow}>
              <span>{t('bz_signature')}</span>
              <Switch
                label={t('bz_signature')}
                checked={d.business.signature.on}
                onChange={(on) => setB({ signature: { ...d.business.signature, on } })}
              />
            </div>
            {d.business.signature.on && (
              <>
                <Field label={t('bz_sig_text')}>
                  <input
                    placeholder={t('bz_ph_sig')}
                    type="text"
                    maxLength={60}
                    value={d.business.signature.text}
                    onChange={(e) =>
                      setB({ signature: { ...d.business.signature, text: e.target.value } })
                    }
                  />
                </Field>
                <ImagePick
                  label={t('bz_sig_image')}
                  value={d.business.signature.image}
                  onChange={(image) => setB({ signature: { ...d.business.signature, image } })}
                />
              </>
            )}
            <Field label={t('bz_stamp')}>
              <select value={d.stamp} onChange={(e) => set({ stamp: e.target.value as Stamp })}>
                {(['none', 'unpaid', 'partial', 'paid'] as const).map((s) => (
                  <option key={s} value={s}>
                    {t(`bz_st_${s}` as Key)}
                  </option>
                ))}
              </select>
            </Field>
            <div className={styles.switchRow}>
              <span>{t('bz_notes_row')}</span>
              <Switch
                label={t('bz_notes_row')}
                checked={d.show.notes}
                onChange={(notes) => setShow({ notes })}
              />
            </div>
            {d.show.notes && (
              <Field label={t('bz_notes_row')}>
                <textarea
                  rows={3}
                  maxLength={600}
                  value={d.notes}
                  onChange={(e) => set({ notes: e.target.value })}
                />
              </Field>
            )}
          </Section>
          <p className={styles.total}>
            {t('bz_total')} <b className="num">{formatMoney(tot.total)}</b>
            {tot.advance > 0 && (
              <span className="small muted"> · {t('bz_due', { amt: formatMoney(tot.due) })}</span>
            )}
          </p>
        </div>
        <div className={styles.pane} data-off={pane !== 'preview' || undefined}>
          <Preview data={preview} label={t(isRcpt ? 'bz_rcpt_h' : 'bz_inv_h')} />
        </div>
      </div>
      {share && <ShareMenu data={preview} onClose={() => setShare(false)} />}
    </>
  );
}

// ---------------------------------------------------------------- saved invoice (read-only)
export function InvoiceView({ p }: { p: ProjectRecord }) {
  const { docId } = useParams();
  const { t } = useI18n();
  const nav = useNavigate();
  const act = useBizActions();
  const sync = useSync();
  const [share, setShare] = useState(false);
  const row = p.invoices.find((x) => x.id === docId);
  // Still on this phone: shown from what was saved here; the number comes when it syncs.
  const saved = sync
    .list()
    .find(
      (o) =>
        o.kind === 'biz.invoice.save' && (o.payload as OpPayloads['biz.invoice.save']).id === docId,
    )?.payload as OpPayloads['biz.invoice.save'] | undefined;
  const waiting = !!saved || !!(row && sync.stateOf(row.id));
  const q = useQuery({
    queryKey: ['bpt-invoice', docId],
    queryFn: () => fetchInvoiceData(db(), docId!),
    enabled: !!row && !saved && !!supabase,
    staleTime: Infinity,
  });
  const back = (
    <Link to={`/business/${p.id}/orders`} className={styles.back}>
      ‹ {t('bz_back_orders')}
    </Link>
  );
  if (!row) return <EmptyState title={t('bz_inv_missing')} actions={back} />;
  const d = saved ? { ...saved.data, number: row.number } : q.data;
  if (!d) return <Skeleton label={t('loading')} />;
  const title = row.number ?? t(saved ? 'inv_no_pending' : 'bz_no_number');
  const again = () => {
    const sp = new URLSearchParams({ from: row.id });
    if (row.kind === 'receipt') sp.set('kind', 'receipt');
    nav(`/business/${p.id}/invoice/${row.order_id}?${sp.toString()}`);
  };
  return (
    <>
      {back}
      <div className={styles.otop} style={{ alignItems: 'center', marginBottom: 10 }}>
        <h2 style={{ margin: 0 }}>{title}</h2>
        <div className={styles.actions}>
          {/* Shared once it has synced, with the number it was given. */}
          <Button variant="primary" disabled={waiting} onClick={() => setShare(true)}>
            {t('bz_share_btn')}
          </Button>
          {!p.closed && !waiting && !row.replaced_by && row.order_id && (
            <Button onClick={again}>{t('bz_new_version')}</Button>
          )}
        </div>
      </div>
      <p className="small muted">{t(row.replaced_by ? 'bz_replaced' : 'bz_read_only')}</p>
      <div className={styles.viewPreview}>
        <Preview data={d} label={title} />
      </div>
      {p.isOwner && !p.closed && (
        <ButtonRow>
          <ConfirmButton
            confirmLabel={t('bz_delete_inv')}
            onConfirm={() =>
              void act.deleteInvoice(p, row).then((ok) => ok && nav(`/business/${p.id}/orders`))
            }
          >
            {t('del')}
          </ConfirmButton>
        </ButtonRow>
      )}
      {share && <ShareMenu data={d} onClose={() => setShare(false)} />}
    </>
  );
}
