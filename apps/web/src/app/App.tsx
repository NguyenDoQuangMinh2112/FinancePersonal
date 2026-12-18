import { Navigate, Route, Routes } from 'react-router';
import { DashboardPage } from '@/features/dashboard/DashboardPage';

/**
 * App routes. The Dashboard preview is the landing screen today; Authentication
 * (Increment 1) adds the gated login/register/onboarding routes in front of it.
 */
export function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
