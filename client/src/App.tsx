import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth, type UserInfo } from './context/AuthContext';
import { Navbar } from './components/Navbar';

const LandingPage = lazy(() => import('./pages/LandingPage').then((m) => ({ default: m.LandingPage })));
const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const ScanPage = lazy(() => import('./pages/ScanPage').then((m) => ({ default: m.ScanPage })));
const CustomerMenuPage = lazy(() => import('./pages/CustomerMenuPage').then((m) => ({ default: m.CustomerMenuPage })));
const OwnerDashboardPage = lazy(() => import('./pages/OwnerDashboardPage').then((m) => ({ default: m.OwnerDashboardPage })));
const KitchenDashboardPage = lazy(() => import('./pages/KitchenDashboardPage').then((m) => ({ default: m.KitchenDashboardPage })));
const WaiterDashboardPage = lazy(() => import('./pages/WaiterDashboardPage').then((m) => ({ default: m.WaiterDashboardPage })));
const ReservationPage = lazy(() => import('./pages/ReservationPage').then((m) => ({ default: m.ReservationPage })));
const SuperAdminPage = lazy(() => import('./pages/SuperAdminPage').then((m) => ({ default: m.SuperAdminPage })));

function PageLoader() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center text-xs text-[#94A3B8]">
      Loading DineFlow...
    </div>
  );
}

function ProtectedRoute({
  allowed,
  children,
}: {
  allowed: Array<UserInfo['roleName']>;
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to="/auth" replace />;
  if (!allowed.includes(user.roleName)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <div className="min-h-screen flex flex-col">
          <Navbar />
          <div className="flex-1">
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/auth" element={<AuthPage />} />
                <Route path="/scan" element={<ScanPage />} />
                <Route path="/dine/:qrToken" element={<CustomerMenuPage />} />
                <Route path="/reserve" element={<ReservationPage />} />

                <Route
                  path="/dashboard/*"
                  element={
                    <ProtectedRoute allowed={['OWNER', 'MANAGER']}>
                      <OwnerDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/kitchen"
                  element={
                    <ProtectedRoute allowed={['OWNER', 'MANAGER', 'CHEF']}>
                      <KitchenDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/waiter"
                  element={
                    <ProtectedRoute allowed={['OWNER', 'MANAGER', 'WAITER']}>
                      <WaiterDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute allowed={['SUPER_ADMIN']}>
                      <SuperAdminPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </div>
        </div>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
