import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchIncomes,
  fetchProjects,
  businessKey,
  receiptPath,
  SyncConflict,
  type BillPayDraft,
  type BillRecord,
  type BizExpenseDraft,
  type BizPaymentDraft,
  type BizPaymentRow,
  type BillPaymentRow,
  type BusinessDetails,
  type IncomeRow,
  type InvoiceRow,
  type OpKind,
  type OpPayloads,
  type OrderDraft,
  type OrderRecord,
  type PayoutDraft,
  type PayoutRow,
  type CapitalDraft,
  type CapitalRow,
  type ProductDraft,
  type ProductRow,
  type ProjectDraft,
  type ProjectRecord,
} from '@dft/api';
import type { Key } from '@dft/i18n';
import { TOAST_MS, useToast } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { errorKey } from '../lib/errors';
import { newId } from '../sync/ids';
import { useOverlaid } from '../sync/overlay';
import '../sync/overlays/business';
import type { Base } from '../sync/store';
import { useQueueActions } from '../sync/actions';

export const bizKey = (uid: string | undefined) => ['business', uid] as const;

const TABLES = [
  'bpt_projects',
  'bpt_partners',
  'bpt_products',
  'bpt_expenses',
  'bpt_expense_payments',
  'bpt_orders',
  'bpt_order_lines',
  'bpt_payments',
  'bpt_payouts',
  'bpt_invoices',
  'bpt_business',
  'bpt_activity',
];

/** The user's business projects, kept in sync with partners through Realtime (spec §6.7). */
export function useProjects(opts: { live?: boolean; enabled?: boolean } = {}) {
  const live = opts.live ?? true;
  const on = opts.enabled ?? true;
  const uid = useAuth().session?.user.id;
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: bizKey(uid),
    queryFn: () => fetchProjects(supabase!, uid!),
    enabled: on && !!uid && !!supabase,
    // Partners change these too: the live screen always checks for news when it opens.
    refetchOnMount: live ? 'always' : true,
  });
  useEffect(() => {
    if (!on || !live || !uid || !supabase) return;
    const client = supabase;
    const refresh = () => void qc.invalidateQueries({ queryKey: bizKey(uid) });
    const ch = client.channel(`business:${uid}:${Math.random().toString(36).slice(2)}`);
    for (const table of TABLES)
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, refresh);
    ch.subscribe();
    return () => void client.removeChannel(ch);
  }, [on, live, uid, qc]);
  // Realtime refreshes the cache; the changes still waiting on this phone stay on top.
  return { ...q, data: useOverlaid('business', q.data) };
}

export function useRefreshBiz() {
  const uid = useAuth().session?.user.id;
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: bizKey(uid) });
}

/** The message for a failed business write: closed project and taken number get their own. */
export function bizErrorKey(e: unknown): Key {
  const hint = (e as { hint?: string } | null)?.hint;
  const why = e instanceof SyncConflict ? e.reason : undefined;
  if (why === 'deleted' || why === 'removed') return 'bz_not_found_p';
  if (why === 'closed') return 'bz_closed_banner';
  if (why === 'locked') return 'bz_locked_banner';
  if (hint === 'project_closed') return 'bz_closed_banner';
  if (hint === 'project_locked') return 'bz_locked_banner';
  if (hint === 'number_taken') return 'bz_number_taken';
  if (hint === 'overpaid') return 'bl_overpaid';
  if (hint === 'below_paid') return 'bl_below_paid';
  return errorKey(e);
}

/** Display name of a partner: "Anu (you)" for the signed-in user. */
export function partnerName(p: ProjectRecord, id: string, you: (name: string) => string): string {
  const m = p.partners.find((x) => x.id === id);
  if (!m) return '?';
  return m.id === p.me ? you(m.display_name) : m.display_name;
}

export const incomesKey = (uid: string | undefined) => ['incomes', uid] as const;

/** One-off income rows (a business profit share added to income, §6.6). */
export function useIncomes(enabled = true) {
  const uid = useAuth().session?.user.id;
  const q = useQuery({
    queryKey: incomesKey(uid),
    queryFn: () => fetchIncomes(supabase!),
    enabled: enabled && !!uid && !!supabase,
    // Small, and the report and Settle up must agree right after a change.
    refetchOnMount: 'always',
  });
  return { ...q, data: useOverlaid('incomes', q.data) };
}

/**
 * Every business change shows at once and syncs in the background. Edits carry the version they
 * started from (`start`, from `startOf` when the form opened), so a change someone else made
 * meanwhile shows in "Couldn't sync" instead of being overwritten. Each returns false only if the
 * phone couldn't keep it.
 */
export function useBizActions() {
  const { t } = useI18n();
  const toast = useToast();
  const { sync, keep, startOf, baseAt } = useQueueActions();
  const label = (title: string, amount?: number) => ({ area: 'biz' as const, title, amount });
  const done = (ok: unknown, msg: Key = 'toast_saved') => {
    if (ok) toast.show(t(msg));
    return !!ok;
  };
  /** Saved when new (`now` undefined), else an edit of row `id` that started at `start`. */
  const versioned = (id: string, start: Base, now: string | undefined) =>
    now === undefined ? { base: null, creates: [id] } : { base: baseAt(id, start, now) };
  const deleteRow = async <K extends OpKind>(
    kind: K,
    payload: OpPayloads[K] & { id: string },
    p: ProjectRecord,
    updatedAt: string,
    title: string,
    amount?: number,
  ) =>
    done(
      await keep(kind, payload, {
        rows: [payload.id],
        base: startOf(payload.id, updatedAt),
        needs: [p.id, payload.id],
        label: label(title, amount),
      }),
      'toast_deleted',
    );

  return {
    startOf,
    /** A new project (`p` undefined) or an edit of `p`; partners left out are removed. */
    async saveProject(p: ProjectRecord | undefined, id: string, draft: ProjectDraft, start: Base) {
      const ownerPartner = p?.me ?? newId();
      const partners = draft.partners.map((x) => (x.me || x.id ? x : { ...x, id: newId() }));
      const made = partners
        .filter((x) => !x.me && !p?.partners.some((m) => m.id === x.id))
        .map((x) => x.id!);
      return done(
        await keep(
          'biz.project.save',
          { id, ownerPartner, draft: { ...draft, partners } },
          {
            rows: [id],
            base: p ? baseAt(id, start, p.row.updated_at) : null,
            creates: p ? made : [id, ownerPartner, ...made],
            needs: p ? [id] : [],
            label: label(draft.name.trim()),
          },
        ),
      );
    },
    async setStatus(p: ProjectRecord, status: 'active' | 'closed') {
      return done(
        await keep(
          'biz.project.status',
          { id: p.id, status },
          {
            rows: [p.id],
            base: startOf(p.id, p.row.updated_at),
            needs: [p.id],
            label: label(p.row.name),
          },
        ),
      );
    },
    async setGst(p: ProjectRecord, on: boolean) {
      return done(
        await keep(
          'biz.project.gst',
          { id: p.id, on },
          {
            rows: [p.id],
            base: startOf(p.id, p.row.updated_at),
            needs: [p.id],
            label: label(p.row.name),
          },
        ),
      );
    },
    /** The project, then its receipt files. */
    async deleteProject(p: ProjectRecord) {
      const receipts = p.expenses.map((e) => e.receipt_path).filter((x): x is string => !!x);
      return done(
        await keep(
          'biz.project.delete',
          { id: p.id, receipts },
          {
            rows: [p.id],
            base: startOf(p.id, p.row.updated_at),
            needs: [p.id],
            label: label(p.row.name),
          },
        ),
        'bz_deleted',
      );
    },
    /** A copy of `p` named `name`; answers its id. */
    async copyProject(p: ProjectRecord, name: string) {
      const id = newId();
      const ownerPartner = newId();
      const op = await keep(
        'biz.project.copy',
        { fromId: p.id, id, name, ownerPartner },
        { rows: [id], creates: [id, ownerPartner], needs: [p.id], label: label(name) },
      );
      return done(op, 'bz_copy_done') ? id : null;
    },
    /**
     * Business details, shared by the partners: an edit that started at `start` (from
     * `startOf(businessKey(p.id), p.businessAt)`). The first save (no details yet) makes them.
     */
    async saveBusiness(p: ProjectRecord, details: BusinessDetails, start: Base) {
      const key = businessKey(p.id);
      const base = baseAt(key, start, p.businessAt);
      return !!(await keep(
        'biz.business.save',
        { projectId: p.id, details },
        {
          rows: [key],
          base,
          ...(base === null ? { creates: [key] } : {}),
          needs: [p.id, key],
          label: label(details.name || p.row.name),
        },
      ));
    },
    async saveProduct(
      p: ProjectRecord,
      x: ProductRow | undefined,
      draft: ProductDraft,
      start: Base,
    ) {
      const id = x?.id ?? newId();
      return done(
        await keep(
          'biz.product.save',
          { id, isNew: !x, projectId: p.id, draft, sort: x ? undefined : p.products.length },
          {
            rows: [id],
            ...versioned(id, start, x?.updated_at),
            needs: [p.id, id],
            label: label(draft.name.trim(), draft.price),
          },
        ),
      );
    },
    deleteProduct: (p: ProjectRecord, x: ProductRow) =>
      deleteRow('biz.product.delete', { id: x.id, projectId: p.id }, p, x.updated_at, x.name),
    /**
     * A new bill (`e` undefined) or an edit of `e`. A new `file` uploads first (the bill waits for
     * it); a receipt taken off or replaced is removed after the bill. `draft.pay` is saved in the
     * same server call: a new payment, or (its id one of the bill's) that payment changed, so a
     * bill and the payment that moves with it can't land half done. `payStart`: where the edit of
     * that payment started (`startOf` when the form opened); it is clash-checked like the bill.
     */
    async saveExpense(
      p: ProjectRecord,
      e: BillRecord | undefined,
      draft: BizExpenseDraft,
      /** `id`: chosen by the form for a new bill, when something else points at it. */
      o: { file: File | null; start: Base; payStart?: Base; id?: string },
    ) {
      const id = e?.id ?? o.id ?? newId();
      const title = draft.title.trim();
      let receipt = draft.receipt;
      if (o.file) {
        try {
          receipt = receiptPath(p.id, o.file, newId());
        } catch {
          toast.show(t('bz_err_file'));
          return false;
        }
        const up = await keep(
          'biz.receipt.upload',
          { projectId: p.id, path: receipt },
          { rows: [id], creates: [receipt], needs: [p.id], blob: o.file, label: label(title) },
        );
        if (!up) return false;
      }
      const pay = draft.pay && { ...draft.pay, id: draft.pay.id ?? newId() };
      const own = pay ? e?.pays.find((x) => x.id === pay.id) : undefined;
      // The payment's version to check, sent only when it is known (a string). While a change of
      // it of ours still waits to send (`{after}` it, now or when the form opened), there is no
      // check; the save needs the payment, so it waits on that change and is held if it sticks.
      const now = own ? startOf(own.id, own.updated_at) : null;
      const payBase =
        own && typeof now === 'string' ? baseAt(own.id, o.payStart ?? null, own.updated_at) : now;
      // A receipt taken off is removed only once this save lands: it waits on the save.
      const old = e?.receipt_path && e.receipt_path !== receipt ? e.receipt_path : null;
      const saved = await keep(
        'biz.expense.save',
        {
          id,
          isNew: !e,
          projectId: p.id,
          draft: { ...draft, receipt, pay },
          ...(typeof payBase === 'string' ? { payBase } : {}),
        },
        {
          rows: [id],
          base: e ? baseAt(id, o.start, e.updated_at) : null,
          // The payment counts as made here too, so an edit of it queued later starts from the
          // version this save lands with.
          creates: [...(e ? [] : [id]), ...(pay ? [pay.id] : []), ...(old ? [old] : [])],
          needs: [
            p.id,
            id,
            ...(receipt ? [receipt] : []),
            ...(pay ? [pay.paidBy] : []),
            ...(own ? [own.id] : []),
          ],
          label: label(title, draft.amount),
        },
      );
      if (!saved) return false;
      if (old)
        await keep(
          'biz.receipt.remove',
          { projectId: p.id, path: old },
          { rows: [id], needs: [p.id, id, old], label: label(title) },
        );
      done(true);
      // The payment it saved, to note its account.
      return pay?.id ?? true;
    },
    async deleteExpense(p: ProjectRecord, e: BillRecord) {
      return deleteRow(
        'biz.expense.delete',
        { id: e.id, projectId: p.id, receipt: e.receipt_path },
        p,
        e.updated_at,
        e.title,
        Number(e.amount),
      );
    },
    async payBill(p: ProjectRecord, e: BillRecord, draft: BillPayDraft) {
      const id = newId();
      const ok = done(
        await keep(
          'biz.billPayment.add',
          { id, projectId: p.id, expenseId: e.id, draft },
          {
            rows: [id, e.id],
            creates: [id],
            needs: [p.id, e.id, draft.paidBy],
            label: label(e.title, draft.amount),
          },
        ),
        'bl_paid_ok',
      );
      return ok && id;
    },
    /** A change of bill payment `x` that started at `start` (from `startOf` when it opened). */
    async updateBillPayment(
      p: ProjectRecord,
      e: BillRecord,
      x: BillPaymentRow,
      draft: BillPayDraft,
      start: Base,
    ) {
      return done(
        await keep(
          'biz.billPayment.update',
          { id: x.id, projectId: p.id, draft },
          {
            rows: [x.id, e.id],
            base: baseAt(x.id, start, x.updated_at),
            // "Makes" the payment's next version: a bill save that moves it waits on this edit
            // (held while it is stuck, dropped with it) and starts from the version it lands.
            creates: [x.id],
            needs: [p.id, e.id, x.id, draft.paidBy],
            label: label(e.title, draft.amount),
          },
        ),
      );
    },
    async deleteBillPayment(p: ProjectRecord, e: BillRecord, x: BillPaymentRow) {
      // Held on this phone while its Undo shows, as a debt payment's delete is: Undo only ever
      // takes the delete back, never records the payment again after it synced. The bill is in
      // its rows, so a payment of the bill made meanwhile waits for it (else: overpaid).
      const op = await keep(
        'biz.billPayment.delete',
        { id: x.id, projectId: p.id },
        {
          rows: [x.id, e.id],
          base: startOf(x.id, x.updated_at),
          needs: [p.id, x.id],
          label: label(e.title, Number(x.amount)),
          holdMs: TOAST_MS,
        },
      );
      if (!op) return false;
      toast.show(t('toast_deleted'), {
        onUndo: () => {
          // Tapped just as the hold ran out: it was sent, so it stays deleted.
          if (!sync.cancel(op.id)) toast.show(t('toast_deleted'));
        },
      });
      return true;
    },
    async saveOrder(p: ProjectRecord, o: OrderRecord | undefined, draft: OrderDraft, start: Base) {
      const id = o?.id ?? newId();
      return done(
        await keep(
          'biz.order.save',
          { id, isNew: !o, projectId: p.id, draft },
          {
            rows: [id],
            ...versioned(id, start, o?.updated_at),
            needs: [p.id, id, ...draft.lines.flatMap((l) => (l.productId ? [l.productId] : []))],
            label: label(draft.name.trim()),
          },
        ),
      );
    },
    deleteOrder: (p: ProjectRecord, o: OrderRecord) =>
      deleteRow(
        'biz.order.delete',
        { id: o.id, projectId: p.id },
        p,
        o.updated_at,
        o.customer_name,
      ),
    async savePayment(
      p: ProjectRecord,
      x: BizPaymentRow | undefined,
      draft: BizPaymentDraft,
      title: string,
      start: Base,
    ) {
      const id = x?.id ?? newId();
      const ok = done(
        await keep(
          'biz.payment.save',
          { id, isNew: !x, projectId: p.id, draft },
          {
            rows: [id],
            ...versioned(id, start, x?.updated_at),
            needs: [p.id, id, draft.orderId, draft.receivedBy],
            label: label(title, draft.amount),
          },
        ),
      );
      return ok && id;
    },
    deletePayment: (p: ProjectRecord, x: BizPaymentRow, title: string) =>
      deleteRow(
        'biz.payment.delete',
        { id: x.id, projectId: p.id },
        p,
        x.updated_at,
        title,
        Number(x.amount),
      ),
    async savePayout(p: ProjectRecord, x: PayoutRow | undefined, draft: PayoutDraft, start: Base) {
      const id = x?.id ?? newId();
      return done(
        await keep(
          'biz.payout.save',
          { id, isNew: !x, projectId: p.id, draft },
          {
            rows: [id],
            ...versioned(id, start, x?.updated_at),
            needs: [p.id, id, draft.from, draft.to],
            label: label(t(x ? 'bz_edit_payout' : 'bz_payout_h'), draft.amount),
          },
        ),
      );
    },
    deletePayout: (p: ProjectRecord, x: PayoutRow) =>
      deleteRow(
        'biz.payout.delete',
        { id: x.id, projectId: p.id },
        p,
        x.updated_at,
        t('bz_payout_h'),
        Number(x.amount),
      ),
    async saveCapital(
      p: ProjectRecord,
      x: CapitalRow | undefined,
      draft: CapitalDraft,
      start: Base,
    ) {
      const id = x?.id ?? newId();
      return done(
        await keep(
          'biz.capital.save',
          { id, isNew: !x, projectId: p.id, draft },
          {
            rows: [id],
            ...versioned(id, start, x?.updated_at),
            needs: [p.id, id, draft.partnerId],
            label: label(t(`bz_k_${draft.kind}`), draft.amount),
          },
        ),
      );
    },
    deleteCapital: (p: ProjectRecord, x: CapitalRow) =>
      deleteRow(
        'biz.capital.delete',
        { id: x.id, projectId: p.id },
        p,
        x.updated_at,
        t(x.kind === 'drawing' ? 'bz_k_drawing' : 'bz_k_capital'),
        Number(x.amount),
      ),
    /** Saved on the phone at once; the number is given when it syncs, unless one was typed. */
    async saveInvoice(p: ProjectRecord, a: OpPayloads['biz.invoice.save'], title: string) {
      return !!(await keep('biz.invoice.save', a, {
        rows: [a.id],
        creates: [a.id],
        needs: [
          p.id,
          a.id,
          ...[a.orderId, a.paymentId, a.replaces].filter((x): x is string => !!x),
        ],
        label: label(title),
      }));
    },
    /** A waiting invoice is taken back; one that has synced (or is sending) is deleted. */
    deleteInvoice: (p: ProjectRecord, row: InvoiceRow) => {
      const save = sync
        .list()
        .find(
          (o) =>
            o.kind === 'biz.invoice.save' &&
            (o.payload as OpPayloads['biz.invoice.save']).id === row.id,
        );
      if (save && sync.cancel(save.id)) return Promise.resolve(done(true, 'toast_deleted'));
      return deleteRow(
        'biz.invoice.delete',
        { id: row.id, projectId: p.id },
        p,
        row.updated_at,
        row.number ?? t('bz_no_number'),
      );
    },
    /** My profit share from `p` added to income (own data: the latest change wins). */
    async saveIncome(p: ProjectRecord, cur: IncomeRow | undefined, amount: number, day: string) {
      const id = cur?.id ?? newId();
      return done(
        await keep(
          'biz.income.save',
          { id, isNew: !cur, projectId: p.id, amount, source: p.row.name, receivedOn: day },
          {
            rows: [id],
            ...(cur ? {} : { creates: [id] }),
            needs: [p.id, id],
            label: label(p.row.name, amount),
          },
        ),
      );
    },
    async removeIncome(p: ProjectRecord, cur: IncomeRow) {
      return done(
        await keep(
          'biz.income.remove',
          { id: cur.id },
          { rows: [cur.id], needs: [cur.id], label: label(p.row.name, Number(cur.amount)) },
        ),
        'toast_deleted',
      );
    },
  };
}
