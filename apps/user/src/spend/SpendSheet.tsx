import type { Spend } from '@dft/core';
import { Sheet } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useSavingsSettings } from '../savings/data';
import { useSpendBudget } from './data';
import { SpendForm, type SpendPrefill } from './SpendForm';

/** "+" → Add expense: the Spending form in a sheet, from any screen. */
export function SpendSheet({
  onClose,
  tabId,
  eventId,
  edit,
  prefill,
}: {
  onClose: () => void;
  tabId?: string;
  eventId?: string;
  /** Change this saved spend instead of adding one. */
  edit?: Spend;
  prefill?: SpendPrefill;
}) {
  const { t } = useI18n();
  const b = useSpendBudget();
  const settingsQ = useSavingsSettings().query;
  return (
    <Sheet open onClose={onClose} title={edit ? t('sp_edit') : t('sp_add')} closeLabel={t('close')}>
      {b ? (
        <SpendForm
          funds={b.funds}
          onLogged={onClose}
          tabId={tabId}
          eventId={eventId}
          edit={edit}
          prefill={prefill}
        />
      ) : (
        <Loader queries={[settingsQ]} variant="form" />
      )}
    </Sheet>
  );
}
