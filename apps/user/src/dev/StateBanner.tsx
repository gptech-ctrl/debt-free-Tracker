import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useToast } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { useSheets } from '../debts/sheets';
import { devState } from './states';
import { screenForm } from './screens';

/**
 * Dev and test builds only: names the previewed state, and for `validation` / `success` runs the
 * screen's main form (sends it empty) or shows its success message.
 */
export function StateBanner() {
  const loc = useLocation();
  const { t } = useI18n();
  const toast = useToast();
  const sheets = useSheets();
  const done = useRef(false);
  const form = screenForm(loc.pathname);

  useEffect(() => {
    if (done.current || (devState !== 'validation' && devState !== 'success')) return;
    done.current = true;
    if (devState === 'success') {
      if (form) toast.show(t(form.success));
      return;
    }
    if (form?.sheet) sheets.open(form.sheet);
    // Once the form is on screen (sheets load on demand), send it empty: its own checks show
    // the messages.
    let tries = 0;
    const id = setInterval(() => {
      const f =
        document.querySelector<HTMLFormElement>('[role=dialog] form') ??
        (form?.sheet ? null : document.querySelector<HTMLFormElement>('main form'));
      if (f) f.requestSubmit();
      if (f || ++tries > 30) clearInterval(id);
    }, 200);
    // Not cleared when the sheet opens (that re-runs this effect); it stops itself.
  }, [form, sheets, t, toast]);

  if (!devState) return null;
  const none = (devState === 'validation' || devState === 'success') && !form;
  return (
    <div
      role="note"
      aria-label="Screen state preview"
      style={{
        position: 'fixed',
        left: 8,
        bottom: 8,
        zIndex: 1000,
        background: '#222',
        color: '#fff',
        font: '12px/1.4 system-ui, sans-serif',
        padding: '6px 10px',
        borderRadius: 8,
        opacity: 0.9,
        pointerEvents: 'none',
      }}
    >
      Preview: <b>{devState}</b>
      {none && ' · this screen has no form'}
    </div>
  );
}
