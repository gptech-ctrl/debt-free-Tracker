import { useRef, useState } from 'react';
import { Button, ButtonRow } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { recognise } from './ocr';

/** "Scan with Camera / Upload": the form fills its empty fields; nothing saves by itself. */
export function ScanButton({ onText }: { onText: (text: string) => boolean }) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<
    '' | 'scan_reading' | 'scan_check' | 'scan_fail' | 'scan_first'
  >('');

  async function read(f: File | undefined) {
    if (input.current) input.current.value = '';
    if (!f) return;
    setState('scan_reading');
    try {
      // `onText` says whether it found anything to use.
      setState(onText(await recognise(f)) ? 'scan_check' : 'scan_fail');
    } catch {
      setState(navigator.onLine ? 'scan_fail' : 'scan_first');
    }
  }

  return (
    <>
      <ButtonRow>
        <Button
          type="button"
          disabled={state === 'scan_reading'}
          onClick={() => input.current?.click()}
        >
          {t('scan_btn')}
        </Button>
      </ButtonRow>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        aria-label={t('scan_btn')}
        onChange={(e) => void read(e.target.files?.[0])}
      />
      {state && (
        <p className="small muted" role="status">
          {t(state)}
        </p>
      )}
    </>
  );
}
