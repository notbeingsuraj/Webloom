import { Routes, Route } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import NewLead from './pages/NewLead';
import LeadDetail from './pages/LeadDetail';
import IntelligenceDashboard from './pages/IntelligenceDashboard';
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
          <Route index element={<ErrorBoundary label="Market Intelligence"><IntelligenceDashboard /></ErrorBoundary>} />
          <Route path="intelligence" element={<ErrorBoundary label="Market Intelligence"><IntelligenceDashboard /></ErrorBoundary>} />
          <Route path="crm" element={<ErrorBoundary label="CRM Dashboard"><Dashboard /></ErrorBoundary>} />
          <Route path="leads" element={<ErrorBoundary label="Leads"><LeadsList /></ErrorBoundary>} />
          <Route path="leads/new" element={<ErrorBoundary label="New Lead"><NewLead /></ErrorBoundary>} />
          <Route path="leads/:id" element={<ErrorBoundary label="Lead Detail"><LeadDetail /></ErrorBoundary>} />
          <Route path="reports" element={<ErrorBoundary label="Reports"><Reports /></ErrorBoundary>} />
          <Route path="settings" element={<ErrorBoundary label="Settings"><Settings /></ErrorBoundary>} />
          <Route path="storage" element={<ErrorBoundary label="Local Storage"><LocalStorage /></ErrorBoundary>} />
          <Route path="predictions" element={<ErrorBoundary label="Predictive Analytics"><PredictiveAnalytics /></ErrorBoundary>} />
        </Route>
        <Route path="*" element={<ErrorBoundary label="Not Found"><NotFound /></ErrorBoundary>} />
      </Routes>
      {/* Site-wide overlays */}
      <CookieConsent />
      <StickyMobileCta />
    </>
  );
}

export default App;