import React, { useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import Home from './pages/Home';
import AboutPage from './pages/AboutPage';
import ServicesPage from './pages/ServicesPage';
import PortfolioPage from './pages/PortfolioPage';
import ProjectDetails from './pages/ProjectDetails';
import StorePage from './pages/StorePage';
import ProductDetailsPage from './pages/ProductDetailsPage';
import CheckoutSuccessPage from './pages/CheckoutSuccessPage';
import CheckoutCancelPage from './pages/CheckoutCancelPage';
import SocialsPage from './pages/SocialsPage';
import ContactPage from './pages/ContactPage';
import AccountPage from './pages/AccountPage';
import AuthPage from './pages/AuthPage';
import AdminPage from './pages/AdminPage';
import NotFoundPage from './pages/NotFoundPage';
import ProtectedRoute from './components/layout/ProtectedRoute';
import { AuthProvider } from './contexts/AuthContext';
import ScopeBoard from './components/ScopeBoard';
import OnboardingWizard from './components/OnboardingWizard';
import './App.css';

// Currency Conversion System (retained from master)
const CURRENCY_CONVERSION = {
  USD: { rate: 1.0, symbol: '$' },
  GBP: { rate: 0.78, symbol: '£' },
  EUR: { rate: 0.92, symbol: '€' },
  AUD: { rate: 1.50, symbol: 'A$' },
  CAD: { rate: 1.37, symbol: 'C$' }
};

const formatPrice = (usdAmount, currCode = 'USD') => {
  const config = CURRENCY_CONVERSION[currCode] || CURRENCY_CONVERSION.USD;
  const converted = usdAmount * config.rate;
  return `${config.symbol}${converted.toLocaleString()}`;
};

// Default scopes (retained from master)
const DEFAULT_PROJECT_SCOPE = {
  packageId: 'business-platform',
  packageName: 'Business Website',
  billingModel: 'project',
  pages: 5,
  timeline: 'standard',
  features: ['seo'],
  featuresText: ['Advanced SEO & Schema'],
  price: 459
};

const DEFAULT_SUBSCRIPTION_SCOPE = {
  packageId: 'dev-on-demand',
  packageName: 'Growth Plan',
  billingModel: 'subscription',
  sla: 'standard',
  features: ['seo-retainer'],
  featuresText: ['SEO & Search Retainer'],
  price: 259
};

function AppContent() {
  const [billingModel, setBillingModel] = useState('project');
  const [currency, setCurrency] = useState('USD');
  const [scope, setScope] = useState(DEFAULT_PROJECT_SCOPE);
  const [isScopeBoardOpen, setIsScopeBoardOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);

  const [toastText, setToastText] = useState('');
  const [toastVisible, setToastVisible] = useState(false);

  const triggerToast = (text) => {
    setToastText(text);
    setToastVisible(true);
    setTimeout(() => {
      setToastVisible(false);
    }, 4000);
  };

  const handleBillingModelChange = (model) => {
    setBillingModel(model);
    if (model === 'project') {
      setScope(DEFAULT_PROJECT_SCOPE);
      triggerToast('Switched to Fixed Project Packages pricing.');
    } else {
      setScope(DEFAULT_SUBSCRIPTION_SCOPE);
      triggerToast('Switched to Monthly Subscriptions pricing.');
    }
  };

  const handleSelectPackage = (pkgId, model) => {
    setScope((prev) => ({
      ...prev,
      packageId: pkgId,
      billingModel: model
    }));
    triggerToast('Selected package tier inside planner.');
  };

  return (
    <div className="App">
      <a className="skip-link" href="#main-content">Skip to main content</a>

      <Navbar
        cartCount={scope ? 1 : 0}
        onCartOpen={() => setIsScopeBoardOpen(true)}
        currency={currency}
        onCurrencyChange={setCurrency}
      />

      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<AboutPage />} />
        <Route
          path="/services"
          element={
            <ServicesPage
              billingModel={billingModel}
              onBillingModelChange={handleBillingModelChange}
              currency={currency}
              scope={scope}
              onSaveScope={(newScope) => {
                setScope(newScope);
                triggerToast('Project scope configuration updated.');
              }}
              formatPrice={formatPrice}
              onSelectPackage={handleSelectPackage}
            />
          }
        />
        <Route path="/portfolio" element={<PortfolioPage />} />
        <Route path="/portfolio/:slug" element={<ProjectDetails />} />
        <Route path="/project/:id" element={<ProjectDetails />} />
        <Route path="/store" element={<StorePage currency={currency} formatPrice={formatPrice} />} />
        <Route path="/store/checkout/success" element={<ProtectedRoute><CheckoutSuccessPage /></ProtectedRoute>} />
        <Route path="/store/checkout/cancel" element={<CheckoutCancelPage />} />
        <Route path="/store/:slug" element={<ProductDetailsPage currency={currency} formatPrice={formatPrice} />} />
        <Route path="/socials" element={<SocialsPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/account" element={<ProtectedRoute><AccountPage /></ProtectedRoute>} />
        <Route path="/login" element={<AuthPage initialMode="login" />} />
        <Route path="/register" element={<AuthPage initialMode="register" />} />
        <Route path="/admin" element={<ProtectedRoute requireAdmin><AdminPage /></ProtectedRoute>} />
        <Route path="/ai-demo" element={<Navigate to="/portfolio" replace />} />
        <Route path="/photography" element={<Navigate to="/portfolio" replace />} />
        <Route path="/garage" element={<Navigate to="/portfolio" replace />} />
        <Route path="/sim-racing" element={<Navigate to="/store" replace />} />
        <Route path="/stream" element={<Navigate to="/store" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>

      <Footer />

      <ScopeBoard
        isOpen={isScopeBoardOpen}
        onClose={() => setIsScopeBoardOpen(false)}
        scope={scope}
        currency={currency}
        formatPrice={formatPrice}
        onOpenWizard={() => {
          setIsScopeBoardOpen(false);
          setIsOnboardingOpen(true);
        }}
        onCheckout={() => {
          setIsScopeBoardOpen(false);
          setIsOnboardingOpen(true);
        }}
        onResetScope={() => {
          setScope(billingModel === 'project' ? DEFAULT_PROJECT_SCOPE : DEFAULT_SUBSCRIPTION_SCOPE);
          setIsScopeBoardOpen(false);
          triggerToast('Scope reset to default tier configuration.');
        }}
        onReset={() => {
          setScope(billingModel === 'project' ? DEFAULT_PROJECT_SCOPE : DEFAULT_SUBSCRIPTION_SCOPE);
          setIsScopeBoardOpen(false);
          triggerToast('Scope reset to default tier configuration.');
        }}
      />

      <OnboardingWizard
        isOpen={isOnboardingOpen}
        onClose={() => setIsOnboardingOpen(false)}
        scope={scope}
        currency={currency}
        formatPrice={formatPrice}
        onSubmitSuccess={(clientData) => {
          setIsOnboardingOpen(false);
          triggerToast(`Thank you ${clientData.name}! Your request has been queued.`);
        }}
      />

      <div className={`toast ${toastVisible ? 'show' : ''}`} style={{ borderLeftColor: 'var(--lime)' }}>
        <div style={{ fontWeight: '600', color: 'white', fontSize: '0.9rem' }}>{toastText}</div>
      </div>
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <Router>
        <AppContent />
      </Router>
    </AuthProvider>
  );
}

export default App;
