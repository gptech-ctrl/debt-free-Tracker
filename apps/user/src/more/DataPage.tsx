import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { eraseMyData, exportData, importData, parseBackup } from '@dft/api';
import { startOfDay } from '@dft/core';
import { Button, ButtonRow, ConfirmButton, Disclaimer, PageTitle, Panel, useToast } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { NeedsNet } from '../lib/NeedsNet';
import { useOnline } from '../lib/online';
import { useSample } from '../lib/sample';
import { copyOrShow } from '../lib/copy';
import { errorKey } from '../lib/errors';

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Drawer → Your data: backup, restore, sample, erase (§7.11 item 7, §18). */
export function DataPage() {
  const { t } = useI18n();
  const { session } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const nav = useNavigate();
  const sample = useSample();
  // Restore, sample data and erase write on the server at once: online only.
  const online = useOnline();
  // Loading clears and refills every sample set, which takes a moment: say so on the button.
  const [loading, setLoading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const uid = session?.user.id;
  if (!uid || !supabase) return null;
  const client = supabase;

  const backup = async () => JSON.stringify(await exportData(client), null, 1);
  const guard = (fn: () => Promise<void>) => async () => {
    try {
      await fn();
    } catch (e) {
      const hint = (e as { hint?: string } | null)?.hint;
      toast.show(t(hint === 'backup_conflict' ? 'err_backup_conflict' : errorKey(e)));
    }
  };

  const download = guard(async () => {
    const url = URL.createObjectURL(new Blob([await backup()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `debt-free-backup-${ymd(startOfDay())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const copy = guard(async () => {
    if (await copyOrShow(await backup())) toast.show(t('copied'));
  });
  const restore = async (f: File | undefined) => {
    if (!f) return;
    const b = parseBackup(await f.text());
    if (file.current) file.current.value = '';
    if (!b) return toast.show(t('bad_file'));
    await guard(async () => {
      await importData(client, b);
      await qc.invalidateQueries();
      toast.show(t('ok_restored'));
    })();
  };
  const erase = guard(async () => {
    await eraseMyData(client, uid);
    await qc.invalidateQueries();
    toast.show(t('toast_deleted'));
    nav('/');
  });

  return (
    <>
      <PageTitle lead={t(import.meta.env.MODE === 'demo' ? 'privacy' : 'data_lead')}>
        {t('data')}
      </PageTitle>
      <Panel>
        <ButtonRow>
          <Button onClick={() => void download()}>{t('dl_backup')}</Button>
          <Button onClick={() => void copy()}>{t('copy_backup')}</Button>
          <Button disabled={!online} onClick={() => file.current?.click()}>
            {t('restore')}
          </Button>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            aria-label={t('restore')}
            onChange={(e) => void restore(e.target.files?.[0])}
          />
        </ButtonRow>
        <ButtonRow>
          <Button
            aria-busy={loading}
            disabled={loading || !online}
            onClick={() => {
              setLoading(true);
              void sample.load().finally(() => setLoading(false));
            }}
          >
            {loading ? t('loading') : t('load_sample')}
          </Button>
          <ConfirmButton
            confirmLabel={t('erase_sure')}
            disabled={!online}
            onConfirm={() => void erase()}
          >
            {t('erase')}
          </ConfirmButton>
        </ButtonRow>
        <NeedsNet />
        <p className="small muted">{t('erase_note')}</p>
      </Panel>
      <Disclaimer>{t('disclaimer')}</Disclaimer>
    </>
  );
}
