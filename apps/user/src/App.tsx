import { BrowserRouter, HashRouter } from 'react-router-dom';

// The demo and GitHub Pages builds run from a static folder with no server rewrites,
// so they route with #/paths.
const Router =
  import.meta.env.MODE === 'demo' || import.meta.env.MODE === 'pages' ? HashRouter : BrowserRouter;
import { ToastProvider } from '@dft/ui';
import { AuthProvider, ProfilePrefs } from './auth/AuthProvider';
import { AuthLayout } from './auth/AuthLayout';
import { I18nProvider, useI18n } from './lib/i18n';
import { supabase } from './lib/supabase';
import { AppRoutes } from './Routes';
import { QueryProvider } from './lib/query';
import { SwUpdates } from './app/SwUpdates';
import { CopyFallback } from './lib/copy';
import { SyncProvider } from './sync/SyncProvider';

function Providers() {
  const { t } = useI18n();
  return (
    <ToastProvider undoLabel={t('undo')}>
      <SwUpdates />
      <CopyFallback />
      {supabase ? (
        <QueryProvider>
          <AuthProvider>
            <SyncProvider>
              <ProfilePrefs />
              <Router>
                <AppRoutes />
              </Router>
            </SyncProvider>
          </AuthProvider>
        </QueryProvider>
      ) : (
        <AuthLayout>
          <h1>{t('app')}</h1>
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
