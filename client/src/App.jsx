import { Navigate, Route, Routes } from 'react-router-dom';
import SiteLayout from './components/SiteLayout.jsx';
import EnquiryPage from './pages/EnquiryPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import TestToolsPage from './pages/TestToolsPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<SiteLayout />}>
        <Route path="/" element={<Navigate to="/request-service" replace />} />
        <Route path="/request-service" element={<EnquiryPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/test-tools" element={<TestToolsPage />} />
        <Route path="*" element={<Navigate to="/request-service" replace />} />
      </Route>
    </Routes>
  );
}
