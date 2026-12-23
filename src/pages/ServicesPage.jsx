import React, { useState, useEffect, useRef } from 'react';
import SeoHead from '../components/layout/SeoHead';
import Services from '../components/Services';
import Configurator from '../components/Configurator';

export default function ServicesPage({ 
  billingModel, 
  onBillingModelChange, 
  currency, 
  scope, 
  onSaveScope, 
  formatPrice, 
  onSelectPackage 
}) {
  const [showPlanner, setShowPlanner] = useState(false);
  const configuratorRef = useRef(null);

  const handleSelectPackage = (pkg) => {
    onSelectPackage(pkg.id, billingModel);
    setShowPlanner(true);
    
    // Smooth scroll down to the configurator
    setTimeout(() => {
      if (configuratorRef.current) {
        configuratorRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 120);
  };

  // Scroll to top on mount
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <main id="main-content" style={{ paddingTop: '100px', minHeight: '100vh', backgroundColor: 'var(--bg-dark)' }}>
      <SeoHead
        title="Website Development Services & Quote Configurator | BiZaRe"
        description="Fixed-price website packages, bespoke quotations, interactive live previews, and project scope planning by BiZaRe."
      />
      {/* Indicative Starting Prices Callout Banner */}
      <div className="container" style={{ marginBottom: '32px' }}>
        <div style={{
          background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.14) 0%, rgba(204, 255, 0, 0.05) 100%)',
          border: '1px solid var(--primary-border)',
          borderRadius: '12px',
          padding: '16px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '12px',
          position: 'relative',
          overflow: 'hidden'
        }}>
          <div style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '4px',
            height: '100%',
            backgroundColor: 'var(--lime)'
          }}></div>
          <span style={{
            color: 'var(--text-main)',
            fontWeight: '600',
            fontSize: '0.95rem',
            textAlign: 'center'
          }}>
            Indicative starting prices — configurable per scope and confirmed upon project review.
          </span>
        </div>
      </div>

      {/* Services grid */}
      <Services 
        onSelectPackage={handleSelectPackage}
        billingModel={billingModel}
        onBillingModelChange={onBillingModelChange}
        currency={currency}
        formatPrice={formatPrice}
      />

      {/* Interactive Scope Configurator Section - mounts after click */}
      {showPlanner && (
        <div ref={configuratorRef} id="configurator-wrapper" style={{ borderTop: '1px solid rgba(255,255,255,0.05)', marginTop: '40px' }}>
          <Configurator 
            initialScope={scope}
            onSaveScope={onSaveScope}
            billingModel={billingModel}
            currency={currency}
            formatPrice={formatPrice}
          />
        </div>
      )}
    </main>
  );
}
