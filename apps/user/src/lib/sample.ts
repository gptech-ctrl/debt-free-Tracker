import { useQueryClient } from '@tanstack/react-query';
import { clearSample, loadSample } from '@dft/api';
import { startOfDay } from '@dft/core';
import { useToast } from '@dft/ui';
import { supabase } from './supabase';
import { useI18n } from './i18n';

/** Load / clear the sample household (§7.15). */
export function useSample() {
  const qc = useQueryClient();
  const toast = useToast();
  const { t } = useI18n();
  const run = (fn: () => Promise<void>) => async () => {
    if (!supabase) return;
    try {
      await fn();
    } catch {
      toast.show(t('err_generic'));
    }
    await qc.invalidateQueries();
  };
  return {
    load: run(() => loadSample(supabase!, startOfDay())),
    clear: run(() => clearSample(supabase!)),
  };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
