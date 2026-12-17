import { PageTitle } from '@dft/ui';
import type { Key } from '@dft/i18n';
import { useI18n } from '../lib/i18n';

/** Stand-in for screens built in later phases. */
export function Placeholder({ title }: { title: Key }) {
  const { t } = useI18n();
  return <PageTitle>{t(title)}</PageTitle>;
}
