import { useRef, useState, type FormEvent } from 'react';
import { startOfDay, toLocalISODate, type EventKind } from '@dft/core';
import type { EventRecord } from '@dft/api';
import { ChipGroup, Field, FieldGrid, FormActions, Sheet, useToast } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { focusField } from '../lib/fieldErrors';
import { FieldNote } from '../lib/FieldNote';
import { OtherNote } from '../lib/OtherNote';
import { useEventActions } from './eventsData';

/** Chip order on screen: the likeliest first. */
const KIND_ORDER: readonly EventKind[] = [
  'travel',
  'medical',
  'wedding',
  'festival',
  'home_repair',
  'education',
  'other',
];

/** Create an event, or edit one's details (and delete it). */
export function EventSheet({
  event,
  onClose,
  onSaved,
  onDeleted,
}: {
  event?: EventRecord;
  onClose: () => void;
  onSaved?: (id: string) => void;
  onDeleted?: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const acts = useEventActions();
  const [name, setName] = useState(event?.name ?? '');
  const [kind, setKind] = useState<EventKind | ''>(event?.kind ?? '');
  const [budget, setBudget] = useState(event?.budget != null ? String(event.budget) : '');
  const [start, setStart] = useState(event?.startDate ?? toLocalISODate(startOfDay()));
  const [end, setEnd] = useState(event?.endDate ?? '');
  const [notes, setNotes] = useState(event?.notes ?? '');
  const [bad, setBad] = useState<{ field: string; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const amt = budget.trim() ? Number(budget) : null;
    const b = !name.trim()
      ? { field: 'name', msg: t('evn_err_name') }
      : !start
        ? { field: 'start', msg: t('evn_err_start') }
        : amt != null && (Number.isNaN(amt) || amt < 0 || amt > 1e9)
          ? { field: 'budget', msg: t('evn_err_budget') }
          : end && end < start
            ? { field: 'end', msg: t('evn_err_end') }
            : !kind
              ? { field: 'kind', msg: t('evn_err_kind') }
              : kind === 'other' && !notes.trim()
                ? { field: 'note', msg: t('oth_err') }
                : null;
    setBad(b);
    if (b?.field === 'kind')
      return form.current?.querySelector<HTMLElement>('[aria-pressed]')?.focus();
    if (b) return focusField(form.current, b.field);
    if (busy) return;
    setBusy(true);
    const id = await acts.save(
      { name, kind: kind as EventKind, startDate: start, endDate: end || null, budget: amt, notes },
      event?.id,
    );
    setBusy(false);
    if (id === false) return;
    toast.show(t('evn_saved_ok'));
    onClose();
    onSaved?.(id);
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(event ? 'evn_edit' : 'evn_new_t')}
      closeLabel={t('close')}
    >
      <form ref={form} onSubmit={submit} noValidate>
        <FieldGrid>
          <Field label={`${t('evn_name')} *`} error={bad?.field === 'name' ? bad.msg : undefined}>
            <input
              name="name"
              maxLength={60}
              placeholder={t('evn_ph_name')}
              value={name}
              onChange={(x) => setName(x.target.value)}
            />
          </Field>
          <Field label={t('evn_budget')} error={bad?.field === 'budget' ? bad.msg : undefined}>
            <input
              name="budget"
              type="number"
              step="any"
              inputMode="decimal"
              value={budget}
              onChange={(x) => setBudget(x.target.value)}
            />
          </Field>
          <Field label={`${t('evn_start')} *`} error={bad?.field === 'start' ? bad.msg : undefined}>
            <input
              name="start"
              type="date"
              value={start}
              onChange={(x) => setStart(x.target.value)}
            />
          </Field>
          <Field label={t('evn_end')} error={bad?.field === 'end' ? bad.msg : undefined}>
            <input name="end" type="date" value={end} onChange={(x) => setEnd(x.target.value)} />
          </Field>
        </FieldGrid>
        <div style={{ marginTop: 12 }}>
          <ChipGroup
            label={t('evn_kind')}
            value={kind}
            onChange={(v) => {
              setKind(v);
              setBad(null);
            }}
            describedBy={bad?.field === 'kind' ? 'evn-kind-err' : undefined}
            options={KIND_ORDER.map((k) => ({ value: k, label: t(`evn_k_${k}`) }))}
          />
          {bad?.field === 'kind' && <FieldNote id="evn-kind-err">{bad.msg}</FieldNote>}
        </div>
        <div style={{ marginTop: 12 }}>
          {kind === 'other' ? (
            <OtherNote
              value={notes}
              onChange={setNotes}
              error={bad?.field === 'note' ? bad.msg : undefined}
              maxLength={300}
            />
          ) : (
            <Field label={t('evn_notes')}>
              <input
                name="notes"
                maxLength={300}
                value={notes}
                onChange={(x) => setNotes(x.target.value)}
              />
            </Field>
          )}
        </div>
        <FormActions
          primary={t(event ? 'save_changes' : 'evn_create')}
          busy={busy}
          note={event ? t('evn_delete_note') : undefined}
          onDelete={
            event
              ? () =>
                  void acts.remove(event.id).then((ok) => {
                    if (!ok) return;
                    toast.show(t('evn_deleted_ok'));
                    onClose();
                    onDeleted?.();
                  })
              : undefined
          }
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
        />
      </form>
    </Sheet>
  );
}
