import { useQueryClient } from '@tanstack/react-query';
import { clearSample, loadSample } from '@dft/api';
import { startOfDay } from '@dft/core';
import { useToast } from '@dft/ui';
import { supabase } from './supabase';
import { useI18n } from './i18n';
import { errorKey } from './errors';

/** Load / clear the sample household (§7.15). */
export function useSample() {
  const qc = useQueryClient();
  const toast = useToast();
  const { t } = useI18n();
  const run =
    (fn: () => Promise<void>, done: 'sample_loaded' | 'sample_cleared') =>
    async (opts?: { quiet?: boolean }): Promise<boolean> => {
      if (!supabase) return false;
      let ok = true;
      try {
        await fn();
        // The tour says what it loaded itself; a message would sit on top of its card.
        if (!opts?.quiet) toast.show(t(done));
      } catch (e) {
        ok = false;
        toast.show(t(errorKey(e)));
      }
      await qc.invalidateQueries();
      return ok;
    };
  return {
    // Clear any earlier sample first so loading twice never doubles it.
    load: run(async () => {
      await clearSample(supabase!);
      await loadSample(supabase!, startOfDay());
    }, 'sample_loaded'),
    clear: run(() => clearSample(supabase!), 'sample_cleared'),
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
