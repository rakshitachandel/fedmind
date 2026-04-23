import { Navigate, Outlet } from 'react-router';
import SplashScreen from '../pages/SplashScreen';
import { useAuthStore } from '../stores/useAuth';

export function PrivateRoute() {
  const { user, loading } = useAuthStore((s) => s);
  if (loading) return <SplashScreen />;
  return user ? <Outlet /> : <Navigate to="/signIn" replace />;
}
