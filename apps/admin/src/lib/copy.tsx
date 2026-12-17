import { useEffect, useState } from 'react';
import { Sheet } from '@dft/ui';
import { useI18n } from './i18n';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const hosts = new Set<(text: string) => void>();

/**
 * Copy to the clipboard. If the browser refuses (no permission, or an old browser), the text is
 * shown in a sheet to copy by hand instead, so nothing is lost. True when it was copied.
 */
export async function copyOrShow(text: string): Promise<boolean> {
  if (await copyText(text)) return true;
  for (const show of hosts) show(text);
  return false;
}

/** Shows text the browser wouldn't copy, ready to select. Mounted once in the app frame. */
export function CopyFallback() {
  const { t } = useI18n();
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    hosts.add(setText);
    return () => void hosts.delete(setText);
  }, []);
  return (
    <Sheet
      open={text !== null}
      onClose={() => setText(null)}
      title={t('pd_copy_h')}
      closeLabel={t('close')}
    >
      <p>{t('pd_copy_p')}</p>
      <textarea
        readOnly
        rows={8}
        style={{ width: '100%', fontFamily: 'monospace', fontSize: 13 }}
        value={text ?? ''}
        aria-label={t('pd_copy_h')}
        onFocus={(e) => e.currentTarget.select()}
        autoFocus
      />
    </Sheet>
  );
}
