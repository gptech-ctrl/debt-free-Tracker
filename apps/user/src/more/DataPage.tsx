import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { eraseMyData, exportData, importData, parseBackup, type RestorePayload } from '@dft/api';
import { startOfDay, xlsx } from '@dft/core';
import {
  Button,
  ButtonRow,
  ConfirmButton,
  Disclaimer,
  KeyValues,
  PageTitle,
  Panel,
  Sheet,
  useToast,
} from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { NeedsNet } from '../lib/NeedsNet';
import { useOnline } from '../lib/online';
import { useSample } from '../lib/sample';
import { copyOrShow } from '../lib/copy';
import { errorKey } from '../lib/errors';
import { backupSheets, previewBackup, type PreviewLine } from './backupFiles';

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
  const [preview, setPreview] = useState<{
    payload: RestorePayload;
    lines: PreviewLine[];
  } | null>(null);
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

  const save = async (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const download = guard(async () => {
    await save(
      new Blob([await backup()], { type: 'application/json' }),
      `debt-free-backup-${ymd(startOfDay())}.json`,
    );
  });
  const copy = guard(async () => {
    if (await copyOrShow(await backup())) toast.show(t('copied'));
  });
  const restore = async (f: File | undefined) => {
    if (!f) return;
    const text = await f.text();
    const b = parseBackup(text);
    if (file.current) file.current.value = '';
    if (!b) return toast.show(t('bad_file'));
    const raw = JSON.parse(text) as {
      data?: Record<string, unknown>;
      tables?: Record<string, unknown>;
    };
    setPreview({ payload: b, lines: previewBackup(raw.data ?? raw.tables ?? {}, uid) });
  };
  const confirmRestore = guard(async () => {
    if (!preview) return;
    await importData(client, preview.payload);
    setPreview(null);
    await qc.invalidateQueries();
    toast.show(t('ok_restored'));
  });
  const excel = guard(async () => {
    const { data } = await exportData(client);
    await save(
      new Blob([xlsx(backupSheets(data)) as BlobPart]),
      `debt-free-${ymd(startOfDay())}.xlsx`,
    );
  });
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
          <Button onClick={() => void excel()}>{t('bk_excel')}</Button>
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
      {preview && (
        <Sheet open onClose={() => setPreview(null)} title={t('restore')} closeLabel={t('close')}>
          <p>{t('bk_replaces')}</p>
          <KeyValues
            items={preview.lines.map(
              (l) =>
                [
                  `${t(`bk_s_${l.section}` as 'bk_s_debts')}${l.restored ? '' : ` · ${t('bk_skipped')}`}`,
                  <span className="num">{l.count}</span>,
                ] as const,
            )}
          />
          <ButtonRow>
            <Button variant="primary" onClick={() => void confirmRestore()}>
              {t('bk_confirm')}
            </Button>
          </ButtonRow>
        </Sheet>
      )}
      <Disclaimer>{t('disclaimer')}</Disclaimer>
    </>
  );
}
