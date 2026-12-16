import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthProvider';
import { SignIn } from './auth/SignIn';
import { SignUp } from './auth/SignUp';
import { VerifyEmail } from './auth/VerifyEmail';
import { ForgotPassword } from './auth/ForgotPassword';
import { SetPassword } from './auth/SetPassword';
import { Shell } from './app/Shell';
import { DebtsPage } from './debts/DebtsPage';
import { Home } from './home/Home';
import { SavingsPage } from './savings/SavingsPage';
import { SplitPage } from './split/SplitPage';
import { CalendarPage } from './calendar/CalendarPage';
import { ProfilePage } from './more/ProfilePage';
import { PasswordPage } from './more/PasswordPage';
import { EmiPage, PrepayPage } from './more/Calculators';
import { DataPage } from './more/DataPage';
import { RemindersPage } from './more/RemindersPage';
import { ToolsPage } from './tools/ToolsPage';
import { LearnPage } from './learn/LearnPage';
import { SpendPage } from './spend/SpendPage';
import { MoneyDatePage } from './habits/MoneyDatePage';
import { flow } from './lib/flow';
import { redirectFor } from './lib/redirect';
import styles from './auth/auth.module.css';

const showGallery = import.meta.env.DEV || import.meta.env.VITE_GALLERY === 'true';
// Built only when shown, so production bundles don't ship the dev gallery.
const Gallery = showGallery
  ? lazy(() => import('./gallery/Gallery').then((m) => ({ default: m.Gallery })))
  : null;

export function AppRoutes() {
  const { status, profile, features } = useAuth();
  const loc = useLocation();
  if (status === 'loading') return <div className={styles.splash} aria-busy="true" />;
  const to = redirectFor(loc.pathname, status, !!profile?.mustChangePassword, flow.get());
  if (to && to !== loc.pathname) return <Navigate to={to} replace />;

  return (
    <Routes>
      <Route path="/signin" element={<SignIn />} />
      <Route path="/signup" element={<SignUp />} />
      <Route path="/verify" element={<VerifyEmail />} />
      <Route path="/forgot" element={<ForgotPassword />} />
      <Route path="/set-password" element={<SetPassword />} />
      <Route path="/tools/*" element={<ToolsPage />} />
      <Route path="/learn/*" element={<LearnPage />} />
      {Gallery && (
        <Route
          path="/dev/gallery"
          element={
            <Suspense fallback={null}>
              <Gallery />
            </Suspense>
          }
        />
      )}
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="/debts/*" element={<DebtsPage />} />
        <Route path="/savings/*" element={<SavingsPage />} />
        {features.split && <Route path="/split/*" element={<SplitPage />} />}
        {features.calendar && <Route path="/calendar" element={<CalendarPage />} />}
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/password" element={<PasswordPage />} />
        {features.emi && <Route path="/emi" element={<EmiPage />} />}
        {features.prepay && <Route path="/prepay" element={<PrepayPage />} />}
        <Route path="/data" element={<DataPage />} />
        <Route path="/reminders" element={<RemindersPage />} />
        <Route path="/spend" element={<SpendPage />} />
        <Route path="/money-date" element={<MoneyDatePage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
