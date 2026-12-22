import { Field } from '@dft/ui';
import { useI18n } from './i18n';

/** What Others was for: asked wherever a person picks Others. */
export function OtherNote({
  value,
  onChange,
  error,
  maxLength,
}: {
  value: string;
  onChange: (v: string) => void;
  error: string | undefined;
  maxLength: number;
}) {
  const { t } = useI18n();
  return (
    <Field label={`${t('oth_desc')} *`} error={error}>
      <input
        name="note"
        maxLength={maxLength}
        placeholder={t('oth_ph')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}
