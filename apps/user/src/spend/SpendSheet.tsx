import { Sheet } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useSavingsSettings } from '../savings/data';
import { useSpendBudget } from './data';
import { SpendForm } from './SpendForm';

/** "+" → Add expense: the Spending form in a sheet, from any screen. */
export function SpendSheet({ onClose, tabId }: { onClose: () => void; tabId?: string }) {
  const { t } = useI18n();
  const b = useSpendBudget();
  const settingsQ = useSavingsSettings().query;
  return (
    <Sheet open onClose={onClose} title={t('sp_add')} closeLabel={t('close')}>
      {b ? (
        <SpendForm funds={b.funds} onLogged={onClose} tabId={tabId} />
      ) : (
        <Loader queries={[settingsQ]} variant="form" />
      )}
    </Sheet>
  );
}
