import { useState, type FormEvent } from 'react';
import { useDraft } from '../lib/drafts';
import {
  JAR_KEYS,
  SPEND_CATEGORIES,
  fundCategory,
  startOfDay,
  toLocalISODate,
  type Fund,
  type Jar,
  type Spend,
} from '@dft/core';
import { Button, ButtonRow, Chip, ConfirmButton, Field, FieldGrid, Icon, useToast } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { useOnline } from '../lib/online';
import { useDebts } from '../debts/data';
import { formatMoney } from '../lib/money';
import { useSpendActions } from './data';
import { CATEGORY_ICON, JAR_COLORS, useCategoryName } from './categories';
import { cardLabel, useOpenCards, usePaidFrom } from './paidFrom';
import { useOpenTabs, useTabs } from './tabsData';
import { useEvents } from './eventsData';
import { EventSheet } from './EventSheet';
import styles from './spend.module.css';

const NEW = '__new_event';

/**
 * Two-tap logging: type the amount, pick what paid for it, tap what it was for. Used on the
 * Spending screen and in the "+" menu's Add expense sheet. A card spend never changes the card's
 * balance; the monthly bill does.
 */
export function SpendForm({
  funds,
  onLogged,
  tabId,
  eventId,
  edit,
}: {
  funds: readonly Fund[];
  onLogged?: () => void;
  /** Opened from a tab's "+ Purchase": that tab is picked. */
  tabId?: string;
  /** Opened from an event page: the spend is linked to that event. */
  eventId?: string;
  /** Change this saved spend instead of adding a new one. */
  edit?: Spend;
}) {
  const { t } = useI18n();
  const acts = useSpendActions();
  const toast = useToast();
  const today = startOfDay();
  const catName = useCategoryName(funds);
  const cards = useOpenCards();
  const tabs = useOpenTabs();
  const online = useOnline();
  const allTabs = useTabs().data ?? [];
  const allCards = useDebts().data ?? [];
  const { events } = useEvents();
  const choices = [...cards, ...tabs.map((x) => ({ id: `tab:${x.id}` }))];
  const [remembered, setRemembered] = usePaidFrom(choices);
  // What the spend was paid from when editing starts: kept unless the user changes it, even if
  // that tab or card has been closed since.
  const was = edit ? (edit.tabId ? `tab:${edit.tabId}` : (edit.paidWith ?? '')) : null;
  // From a tab page the tab is picked for this sheet only; it isn't remembered for later.
  const [fromTab, setFromTab] = useState<string | null>(was ?? (tabId ? `tab:${tabId}` : null));
  const paidFrom = fromTab ?? remembered;
  const setPaidFrom = (v: string) => {
    setFromTab(edit ? v : null);
    if (!edit) setRemembered(v);
  };
  const [pick, setPick] = useState({
    jar: edit?.jar ?? ('' as Jar | ''),
    cat: edit?.category ?? '',
  });
  const [evPick, setEvPick] = useState(edit?.eventId ?? eventId ?? '');
  const [newEvent, setNewEvent] = useState(false);
  const openEvents = events.filter((e) => !e.closed);
  // The event it is already in stays a choice, even once closed.
  const current = edit?.eventId ? events.find((e) => e.id === edit.eventId && e.closed) : undefined;
  // A pick that is no longer open (closed meanwhile) counts as none, unless the spend is already in it.
  const pickedEv =
    evPick && (evPick === edit?.eventId || openEvents.some((e) => e.id === evPick)) ? evPick : '';
  const tab = paidFrom.startsWith('tab:')
    ? tabs.find((x) => `tab:${x.id}` === paidFrom)
    : undefined;
  // Closed tab or card the spend is already on: shown as the current choice.
  const keptTab =
    was && was.startsWith('tab:') && !tab ? allTabs.find((x) => `tab:${x.id}` === was) : undefined;
  const keptCard =
    was && !was.startsWith('tab:') && !cards.some((c) => c.id === was)
      ? allCards.find((c) => c.id === was)
      : undefined;
  // In the + sheet its draft goes when the sheet closes; on the Spending page when it's logged.
  // Editing keeps no draft: it starts from the saved spend.
  const dk = edit ? null : onLogged ? 'sheet:spend' : 'page:spend';
  const [amount, setAmount, clearAmount] = useDraft(
    dk && `${dk}:amount`,
    edit ? String(edit.amount) : '',
  );
  const [note, setNote, clearNote] = useDraft(dk && `${dk}:note`, edit?.note ?? '');
  const [date, setDate] = useDraft(
    dk && `${dk}:date`,
    () => edit?.spentOn ?? toLocalISODate(today),
  );
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  /** Where the spend was paid from: untouched when editing and Paid from wasn't changed. */
  function source() {
    if (edit && paidFrom === was)
      return { paidWith: edit.paidWith ?? null, tabId: edit.tabId ?? null };
    return {
      paidWith: tab || !paidFrom ? null : paidFrom,
      tabId: tab ? tab.id : null,
    };
  }

  async function save() {
    const amt = Number(amount);
    if (!(amt > 0) || amt > 1e9) {
      setErr(t('sp_amt_err'));
      return;
    }
    if (busy || !edit || !pick.jar || !online) return;
    setErr('');
    setBusy(true);
    const ok = await acts.update(edit.id, {
      id: edit.id,
      amount: amt,
      jar: pick.jar,
      category: pick.cat,
      note,
      spentOn: date,
      ...source(),
      eventId: pickedEv || null,
    });
    setBusy(false);
    if (ok) {
      toast.show(t('sp_updated_ok'));
      onLogged?.();
    }
  }

  async function log(jar: Jar, category: string) {
    if (edit) {
      setPick({ jar, cat: category });
      return;
    }
    const amt = Number(amount);
    if (!(amt > 0) || amt > 1e9) {
      setErr(t('sp_amt_err'));
      return;
    }
    if (busy) return;
    setErr('');
    setBusy(true);
    const ok = await acts.add({
      amount: amt,
      jar,
      category,
      note,
      spentOn: date,
      ...source(),
      eventId: pickedEv || null,
    });
    setBusy(false);
    if (ok) {
      const evName = events.find((e) => e.id === pickedEv)?.name;
      const saved = evName
        ? t('sp_saved_ev', { x: formatMoney(amt), c: catName(category), e: evName })
        : t('sp_saved', { x: formatMoney(amt), c: catName(category) });
      toast.show(
        ok === 'queued'
          ? t('ob_saved', { x: formatMoney(amt), c: catName(category) })
          : `${saved}. ${t('ok_spend_next')}`,
      );
      setAmount('');
      setNote('');
      clearAmount();
      clearNote();
      onLogged?.();
    }
  }

  return (
    <>
      <form
        // Expenses can be logged offline: they wait on the phone and send later. Changing a saved
        // one needs the internet.
        data-offline-ok={edit ? undefined : ''}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (edit) void save();
          else void log('wants', 'other');
        }}
      >
        <FieldGrid>
          <Field label={t('sp_amount')} error={err || undefined}>
            <input
              className={styles.amt}
              type="number"
              min={1}
              step="any"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label={t('sp_paid_from')}>
            <select value={paidFrom} onChange={(e) => setPaidFrom(e.target.value)}>
              <option value="">{t('sp_paid_savings')}</option>
              {cards.map((c) => (
                <option key={c.id} value={c.id}>
                  {cardLabel(c)}
                </option>
              ))}
              {keptCard && <option value={keptCard.id}>{cardLabel(keptCard)}</option>}
              {(tabs.length > 0 || keptTab) && (
                <optgroup label={t('tab_h')}>
                  {keptTab && (
                    <option value={`tab:${keptTab.id}`}>
                      {keptTab.purpose
                        ? t('tab_opt', { shop: keptTab.shop, purpose: keptTab.purpose })
                        : keptTab.shop}
                    </option>
                  )}
                  {tabs.map((x) => (
                    <option key={x.id} value={`tab:${x.id}`}>
                      {x.purpose ? t('tab_opt', { shop: x.shop, purpose: x.purpose }) : x.shop}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </Field>
          <Field label={t('sp_date')}>
            <input
              type="date"
              max={toLocalISODate(today)}
              value={date}
              onChange={(e) => setDate(e.target.value || toLocalISODate(today))}
            />
          </Field>
          <Field label={t('sp_note')}>
            <input maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Field label={t('sp_event')}>
            <select
              value={evPick}
              onChange={(e) =>
                e.target.value === NEW ? setNewEvent(true) : setEvPick(e.target.value)
              }
            >
              <option value="">{t('sp_event_none')}</option>
              {openEvents.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
              {current && <option value={current.id}>{current.name}</option>}
              <option value={NEW}>{t('sp_event_new')}</option>
            </select>
          </Field>
        </FieldGrid>
      </form>
      {!edit && tab && Number(amount) > 0 && (
        <p className="small muted" role="status" style={{ margin: '10px 0 0' }}>
          {t('tab_adds', {
            x: formatMoney(Number(amount)),
            shop: tab.shop,
            y: formatMoney(Math.round((tab.summary.due + Number(amount)) * 100) / 100),
          })}
        </p>
      )}
      <p className="small muted" style={{ margin: '10px 0 4px' }}>
        {edit ? t('sp_edit_tap') : t('sp_tap')}
      </p>
      {JAR_KEYS.map((jar) => (
        <div key={jar} className={styles.chipRow}>
          <span className={styles.jarTag}>
            <i style={{ background: JAR_COLORS[jar] }} aria-hidden="true" />
            {t(`jar_${jar}`)}
          </span>
          <div role="group" aria-label={t(`jar_${jar}`)} className={styles.chips}>
            {funds
              .filter((f) => f.jar === jar)
              .map((f) => (
                <Chip
                  key={f.id}
                  disabled={busy}
                  pressed={edit ? pick.cat === fundCategory(f.id) : undefined}
                  onClick={() => void log(jar, fundCategory(f.id))}
                >
                  <Icon name="c_saved" size={16} />
                  {f.name}
                </Chip>
              ))}
            {SPEND_CATEGORIES.filter((c) => c.jar === jar).map((c) => (
              <Chip
                key={c.key}
                disabled={busy}
                pressed={edit ? pick.cat === c.key : undefined}
                onClick={() => void log(jar, c.key)}
              >
                <Icon name={CATEGORY_ICON[c.key]} size={16} />
                {t(`spc_${c.key}`)}
              </Chip>
            ))}
          </div>
        </div>
      ))}
      {edit && (
        <>
          {!online && (
            <p className="small muted" role="status" style={{ margin: '10px 0 0' }}>
              {t('sp_edit_offline')}
            </p>
          )}
          <ButtonRow>
            <Button variant="primary" disabled={busy || !online} onClick={() => void save()}>
              {t('sp_save_changes')}
            </Button>
            <ConfirmButton
              disabled={busy || !online}
              confirmLabel={t('del_sure')}
              onConfirm={() => {
                void acts.remove(edit);
                onLogged?.();
              }}
            >
              {t('sp_delete_spend')}
            </ConfirmButton>
          </ButtonRow>
        </>
      )}
      {newEvent && (
        <EventSheet onClose={() => setNewEvent(false)} onSaved={(id) => setEvPick(id)} />
      )}
    </>
  );
}
