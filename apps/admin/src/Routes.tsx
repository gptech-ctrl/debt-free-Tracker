import { Skeleton } from '@dft/ui';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthProvider';
import { drafts } from './lib/drafts';
import { SignIn } from './auth/SignIn';
import { ForgotPassword } from './auth/ForgotPassword';
import { Shell } from './Shell';
import { Dashboard } from './pages/Dashboard';
import { Users } from './pages/Users';
import { UserDetail } from './pages/UserDetail';
import { FeatureControls } from './pages/FeatureControls';
import styles from './auth/auth.module.css';

const PUBLIC = ['/signin', '/forgot'];

export function AppRoutes() {
  const { status, profile } = useAuth();
  const loc = useLocation();
  if (status === 'loading')
    return (
      <div className={styles.boot}>
        <Skeleton variant="hero" />
      </div>
    );
  const isPublic = PUBLIC.includes(loc.pathname);
  if (status === 'signedOut' && !isPublic) return <Navigate to="/signin" replace />;
  // Signed in again after the session ended: back to that page (the shell then forgets it).
  if (status === 'signedIn' && isPublic)
    return <Navigate to={(profile && drafts.returnTo.peek(profile.id)) || '/'} replace />;
  return (
    <Routes>
      <Route path="/signin" element={<SignIn />} />
      <Route path="/forgot" element={<ForgotPassword />} />
      <Route element={<Shell />}>
        <Route index element={<Dashboard />} />
        <Route path="/users" element={<Users />} />
        <Route path="/users/:id" element={<UserDetail />} />
        <Route path="/features" element={<FeatureControls />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
