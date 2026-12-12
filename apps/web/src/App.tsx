import { Routes, Route } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import NewLead from './pages/NewLead';
import LeadDetail from './pages/LeadDetail';
import IntelligenceDashboard from './pages/IntelligenceDashboard';
import BusinessAudit from './pages/BusinessAudit';
import LocalStorage from './pages/LocalStorage';
import PredictiveAnalytics from './pages/PredictiveAnalytics';
import LeadsList from './pages/LeadsList';
import Reports from './pages/Reports';
import Settings from './pages/Settings';
import NotFound from './pages/NotFound';
import Layout from './components/Layout';
import ErrorBoundary from './components/ErrorBoundary';
import CookieConsent from './components/CookieConsent';
import StickyMobileCta from './components/StickyMobileCta';

function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<ErrorBoundary label="Intelligence Overview"><IntelligenceDashboard /></ErrorBoundary>} />
          <Route path="intelligence" element={<ErrorBoundary label="Market Intelligence"><IntelligenceDashboard /></ErrorBoundary>} />
          <Route path="crm" element={<ErrorBoundary label="Legacy Business Workspace"><Dashboard /></ErrorBoundary>} />
          <Route path="leads" element={<ErrorBoundary label="Business Portfolio"><LeadsList /></ErrorBoundary>} />
          <Route path="leads/new" element={<ErrorBoundary label="New Business Audit"><NewLead /></ErrorBoundary>} />
          <Route path="leads/:id" element={<ErrorBoundary label="Business Workspace"><LeadDetail /></ErrorBoundary>} />
          <Route path="businesses/:id/audit" element={<ErrorBoundary label="Business Audit"><BusinessAudit /></ErrorBoundary>} />
          <Route path="reports" element={<ErrorBoundary label="Audit Reports"><Reports /></ErrorBoundary>} />
          <Route path="settings" element={<ErrorBoundary label="Settings"><Settings /></ErrorBoundary>} />
          <Route path="storage" element={<ErrorBoundary label="Data & Sources"><LocalStorage /></ErrorBoundary>} />
          <Route path="predictions" element={<ErrorBoundary label="Growth & Risk Forecasts"><PredictiveAnalytics /></ErrorBoundary>} />
        </Route>
        <Route path="*" element={<ErrorBoundary label="Not Found"><NotFound /></ErrorBoundary>} />
      </Routes>
      <CookieConsent />
      <StickyMobileCta />
    </>
  );
}
export default App;
