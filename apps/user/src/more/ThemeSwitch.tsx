import { useState } from 'react';
import { ChipGroup } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { applyTheme, readTheme, type Theme } from '../lib/theme';

export function ThemeSwitch() {
  const { t } = useI18n();
  const [theme, setTheme] = useState(readTheme);
  const pick = (v: Theme) => {
    applyTheme(v);
    setTheme(v);
  };
  return (
    <ChipGroup
      label={t('rd_theme')}
      value={theme}
      onChange={pick}
      options={[
        { value: 'system', label: t('rd_theme_system') },
        { value: 'light', label: t('rd_theme_light') },
        { value: 'dark', label: t('rd_theme_dark') },
      ]}
    />
  );
}
