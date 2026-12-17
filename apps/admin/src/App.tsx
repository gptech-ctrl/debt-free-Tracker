import { BrowserRouter, HashRouter } from 'react-router-dom';

// The demo and GitHub Pages builds run from a static folder with no server rewrites,
// so they route with #/paths.
const Router =
  import.meta.env.MODE === 'demo' || import.meta.env.MODE === 'pages' ? HashRouter : BrowserRouter;
import { ToastProvider } from '@dft/ui';
import { CopyFallback } from './lib/copy';
import { AuthProvider } from './auth/AuthProvider';
import { AuthLayout } from './auth/AuthLayout';
import { I18nProvider, useI18n } from './lib/i18n';
import { supabase } from './lib/supabase';
import { QueryProvider } from './lib/query';
import { AppRoutes } from './Routes';

function Providers() {
  const { t } = useI18n();
  return (
    <ToastProvider undoLabel={t('undo')}>
      <CopyFallback />
      {supabase ? (
        <QueryProvider>
          <AuthProvider>
            <Router>
              <AppRoutes />
            </Router>
          </AuthProvider>
        </QueryProvider>
      ) : (
        <AuthLayout>
          <h1>{t('ad_full')}</h1>
          <p className="muted">VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY</p>
        </AuthLayout>
      )}
    </ToastProvider>
  );
}

export function App() {
  return (
    <I18nProvider>
      <Providers />
    </I18nProvider>
  );
}
