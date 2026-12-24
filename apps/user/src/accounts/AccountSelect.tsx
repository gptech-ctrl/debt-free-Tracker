import { Field } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import type { useAccountPick } from './data';

/** "Paid from" / "Received in". Nothing at all until there is an account. */
export function AccountSelect({
  pick,
  label,
}: {
  pick: ReturnType<typeof useAccountPick>;
  label: string;
}) {
  const { t } = useI18n();
  if (!pick.open.length) return null;
  return (
    <Field label={label}>
      <select value={pick.value} onChange={(e) => pick.set(e.target.value)}>
        <option value="">{t('ac_none')}</option>
        {pick.open.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
    </Field>
  );
}
