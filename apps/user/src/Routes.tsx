import { AccountsPage } from './accounts/AccountsPage';
import { GaragePage, PoliciesPage } from './garage/GaragePage';
import { VehiclePage } from './garage/VehiclePage';
import { Skeleton } from '@dft/ui';
import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthProvider';
import { SignIn } from './auth/SignIn';
import { Shell } from './app/Shell';
import { DuePage } from './home/DuePage';
import { Home } from './home/Home';
import { BillsPage } from './bills/BillList';
import { flow } from './lib/flow';
import { redirectFor } from './lib/redirect';
import { drafts } from './lib/drafts';
import { ScreenBoundary } from './lib/Loader';
import styles from './auth/auth.module.css';

// Each area is its own file, downloaded the first time it is opened (the service worker
// then keeps them all for offline use).
const SignUp = lazy(() => import('./auth/SignUp').then((m) => ({ default: m.SignUp })));
const VerifyEmail = lazy(() =>
  import('./auth/VerifyEmail').then((m) => ({ default: m.VerifyEmail })),
);
const ForgotPassword = lazy(() =>
  import('./auth/ForgotPassword').then((m) => ({ default: m.ForgotPassword })),
);
const SetPassword = lazy(() =>
  import('./auth/SetPassword').then((m) => ({ default: m.SetPassword })),
);
const DebtsPage = lazy(() => import('./debts/DebtsPage').then((m) => ({ default: m.DebtsPage })));
const LegalPage = lazy(() => import('./legal/LegalPage').then((m) => ({ default: m.LegalPage })));
const SavingsPage = lazy(() =>
  import('./savings/SavingsPage').then((m) => ({ default: m.SavingsPage })),
);
const BusinessPage = lazy(() =>
  import('./business/BusinessPage').then((m) => ({ default: m.BusinessPage })),
);
const SplitPage = lazy(() => import('./split/SplitPage').then((m) => ({ default: m.SplitPage })));
const CalendarPage = lazy(() =>
  import('./calendar/CalendarPage').then((m) => ({ default: m.CalendarPage })),
);
const SyncPage = lazy(() => import('./sync/SyncPage').then((m) => ({ default: m.SyncPage })));
const NotificationsPage = lazy(() =>
  import('./notifications/NotificationsPage').then((m) => ({ default: m.NotificationsPage })),
);
const ProfilePage = lazy(() =>
  import('./more/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const PasswordPage = lazy(() =>
  import('./more/PasswordPage').then((m) => ({ default: m.PasswordPage })),
);
const MorePage = lazy(() => import('./more/MorePage').then((m) => ({ default: m.MorePage })));
const DataPage = lazy(() => import('./more/DataPage').then((m) => ({ default: m.DataPage })));
const RemindersPage = lazy(() =>
  import('./more/RemindersPage').then((m) => ({ default: m.RemindersPage })),
);
const ToolsPage = lazy(() => import('./tools/ToolsPage').then((m) => ({ default: m.ToolsPage })));
const LearnPage = lazy(() => import('./learn/LearnPage').then((m) => ({ default: m.LearnPage })));
const SpendPage = lazy(() => import('./spend/SpendPage').then((m) => ({ default: m.SpendPage })));
const TabPage = lazy(() => import('./spend/TabPage').then((m) => ({ default: m.TabPage })));
const EventPage = lazy(() => import('./spend/EventPage').then((m) => ({ default: m.EventPage })));
const ReportPage = lazy(() =>
  import('./report/ReportPage').then((m) => ({ default: m.ReportPage })),
);
const HelpPage = lazy(() => import('./help/HelpPage').then((m) => ({ default: m.HelpPage })));
const MoneyDatePage = lazy(() =>
  import('./habits/MoneyDatePage').then((m) => ({ default: m.MoneyDatePage })),
);
const EmiPage = lazy(() => import('./more/Calculators').then((m) => ({ default: m.EmiPage })));
const PrepayPage = lazy(() =>
  import('./more/Calculators').then((m) => ({ default: m.PrepayPage })),
);

const showGallery = import.meta.env.DEV || import.meta.env.VITE_GALLERY === 'true';
// Built only when shown, so production bundles don't ship the dev gallery.
const Gallery = showGallery
  ? lazy(() => import('./gallery/Gallery').then((m) => ({ default: m.Gallery })))
  : null;

export function AppRoutes() {
  const { status, profile, features, session } = useAuth();
  const loc = useLocation();
  // Once signed in and idle, fetch the main tabs' files in the background, so the first tap on
  // Debts, Savings, Split or Calendar doesn't wait for a download.
  useEffect(() => {
    if (status !== 'signedIn') return;
    const id = setTimeout(() => {
      for (const load of [
        () => import('./debts/DebtsPage'),
        () => import('./savings/SavingsPage'),
        () => import('./split/SplitPage'),
        () => import('./calendar/CalendarPage'),
        () => import('./spend/SpendPage'),
      ])
        void load().catch(() => undefined);
    }, 2000);
    return () => clearTimeout(id);
  }, [status]);
  if (status === 'loading')
    return (
      <div className={styles.boot}>
        <Skeleton variant="hero" />
      </div>
    );
  let to = redirectFor(loc.pathname, status, !!profile?.mustChangePassword, flow.get());
  // Signed in again after the session ended: back to where they were (Shell clears it there).
  if (to === '/' && session) to = drafts.returnTo.peek(session.user.id) ?? '/';
  if (to && to !== loc.pathname) return <Navigate to={to} replace />;

  const signedIn = status === 'signedIn';
  // Free tools, Learn and the legal pages: their own header when signed out; inside the app
  // frame (tabs and menu stay put) when signed in.
  const openPages = (
    <>
      <Route path="/tools/*" element={<ToolsPage />} />
      <Route path="/learn/*" element={<LearnPage />} />
      <Route path="/privacy" element={<LegalPage kind="privacy" />} />
      <Route path="/terms" element={<LegalPage kind="terms" />} />
    </>
  );
  return (
    <ScreenBoundary resetKey={loc.pathname}>
      <Suspense
        fallback={
          <div className={styles.boot}>
            <Skeleton />
          </div>
        }
      >
        <Routes>
          <Route path="/signin" element={<SignIn />} />
          <Route path="/signup" element={<SignUp />} />
          <Route path="/verify" element={<VerifyEmail />} />
          <Route path="/forgot" element={<ForgotPassword />} />
          <Route path="/set-password" element={<SetPassword />} />
          {!signedIn && openPages}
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
            <Route path="/due" element={<DuePage />} />
            <Route path="/debts/*" element={<DebtsPage />} />
            <Route path="/savings/*" element={<SavingsPage />} />
            {features.split && <Route path="/split/*" element={<SplitPage />} />}
            {features.calendar && <Route path="/calendar" element={<CalendarPage />} />}
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/password" element={<PasswordPage />} />
            {features.business && <Route path="/business/*" element={<BusinessPage />} />}
            {features.emi && <Route path="/emi" element={<EmiPage />} />}
            {features.prepay && <Route path="/prepay" element={<PrepayPage />} />}
            <Route path="/more" element={<MorePage />} />
            <Route path="/data" element={<DataPage />} />
            <Route path="/reminders" element={<RemindersPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/sync" element={<SyncPage />} />
            <Route path="/spend" element={<SpendPage />} />
            <Route path="/spend/tabs/:id" element={<TabPage />} />
            <Route path="/spend/events/:id" element={<EventPage />} />
            <Route path="/bills" element={<BillsPage />} />
            <Route path="/accounts" element={<AccountsPage />} />
            <Route path="/garage" element={<GaragePage />} />
            <Route path="/garage/:id" element={<VehiclePage />} />
            <Route path="/policies" element={<PoliciesPage />} />
            <Route path="/report" element={<ReportPage />} />
            <Route path="/money-date" element={<MoneyDatePage />} />
            <Route path="/help/*" element={<HelpPage />} />
            {signedIn && openPages}
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ScreenBoundary>
  );
}
