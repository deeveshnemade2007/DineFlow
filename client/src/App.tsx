import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth, type UserInfo } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { ScanPage } from './pages/ScanPage';
import { CustomerMenuPage } from './pages/CustomerMenuPage';
import { OwnerDashboardPage } from './pages/OwnerDashboardPage';
import { KitchenDashboardPage } from './pages/KitchenDashboardPage';
import { WaiterDashboardPage } from './pages/WaiterDashboardPage';
import { ReservationPage } from './pages/ReservationPage';
import { SuperAdminPage } from './pages/SuperAdminPage';

function ProtectedRoute({
  allowed,
  children,
}: {
  allowed: Array<UserInfo['roleName']>;
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-xs text-[#94A3B8]">
        Loading session...
      </div>
    );
  }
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
          </div>
        </div>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
