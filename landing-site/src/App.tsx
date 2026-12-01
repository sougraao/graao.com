/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Lenis from 'lenis';
import { BrandProvider, useBrand } from './context/BrandContext';
import { MarketingHeader } from './components/MarketingHeader';
import { HeroExperience } from './components/HeroExperience';
import { ProblemAndShift } from './components/ProblemAndShift';
import { WhiteLabelLab } from './components/WhiteLabelLab';
import { ProductJourney } from './components/ProductJourney';
import { AIPlayground } from './components/AIPlayground';
import { RevenueSimulator } from './components/RevenueSimulator';
import { SolutionBuilder } from './components/SolutionBuilder';
import { IndustryExplorer } from './components/IndustryExplorer';
import { MobileAndBrazilian } from './components/MobileAndBrazilian';
import { CredibilityAndOnboarding } from './components/CredibilityAndOnboarding';
import { CompetitorComparison } from './components/CompetitorComparison';
import { PricingAndFAQ } from './components/PricingAndFAQ';
import { FinalCTAAndFooter } from './components/FinalCTAAndFooter';
import { OnboardingModal, CookieConsentBar } from './components/InteractiveModals';
import { InstitutionalPage } from './components/InstitutionalPages';
import { getAnalyticsConsent, trackEvent } from './utils/analytics';
import { useActiveChapter } from './components/ScrollMotion';

const INSTITUTIONAL_ROUTES = new Set(['/seguranca', '/sobre', '/termos', '/privacidade']);

const ROUTE_TITLES: Record<string, string> = {
  '/': 'graao | Plataforma White Label para Agências de Marketing',
  '/seguranca': 'Segurança e LGPD | graao',
  '/sobre': 'Sobre a graao | Tecnologia para Agências',
  '/termos': 'Termos de Uso | graao',
  '/privacidade': 'Política de Privacidade | graao',
};

function AppContent() {
  const { onboardingOpen } = useBrand();
  const lenisRef = useRef<Lenis | null>(null);
  const [currentPath, setCurrentPath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [showCookieBanner, setShowCookieBanner] = useState<boolean>(
    () => getAnalyticsConsent() === 'pending'
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    const lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 0.95,
      touchMultiplier: 1.15,
    });

    lenisRef.current = lenis;
    let rafId = 0;

    const raf = (time: number) => {
      lenis.raf(time);
      rafId = window.requestAnimationFrame(raf);
    };
    rafId = window.requestAnimationFrame(raf);

    return () => {
      window.cancelAnimationFrame(rafId);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!lenisRef.current) return;
    if (onboardingOpen) {
      lenisRef.current.stop();
    } else {
      lenisRef.current.start();
    }
  }, [onboardingOpen]);

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.title = ROUTE_TITLES[currentPath] || ROUTE_TITLES['/'];
    trackEvent('marketing_page_view', { path: currentPath });
  }, [currentPath]);

  const handleNavigate = useCallback((path: string, anchor?: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
      setCurrentPath(path);
    }

    if (anchor) {
      window.setTimeout(() => {
        const el = document.querySelector<HTMLElement>(anchor);
        if (!el) return;
        if (lenisRef.current) {
          lenisRef.current.scrollTo(el, { offset: -84 });
        } else {
          el.scrollIntoView({ behavior: 'auto' });
        }
      }, 60);
    } else if (lenisRef.current) {
      lenisRef.current.scrollTo(0);
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const isInstitutionalView = INSTITUTIONAL_ROUTES.has(currentPath);
  const activeChapter = useActiveChapter(!isInstitutionalView);

  return (
    <div className="relative min-h-screen flex flex-col bg-[#FAFAFA] text-[#1A1A1A] overflow-x-clip">
      {/* Subtle SVG grain filter used by shiny gradient display typography */}
      <svg aria-hidden="true" className="absolute w-0 h-0 pointer-events-none">
        <defs>
          <filter id="graao-noise">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" />
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.24 0"
            />
            <feComposite in2="SourceGraphic" operator="in" result="noise" />
            <feBlend in="SourceGraphic" in2="noise" mode="multiply" />
          </filter>
        </defs>
      </svg>

      {/* Architectural vertical frame hairlines */}
      <div
        aria-hidden="true"
        className="hidden 2xl:block pointer-events-none fixed inset-y-0 left-1/2 -translate-x-[calc(50%+40.5rem)] w-px bg-white/[0.08] mix-blend-difference z-[5]"
      />
      <div
        aria-hidden="true"
        className="hidden 2xl:block pointer-events-none fixed inset-y-0 left-1/2 translate-x-[calc(-50%+40.5rem)] w-px bg-white/[0.08] mix-blend-difference z-[5]"
      />

      <MarketingHeader
        currentPath={currentPath}
        activeNavGroup={isInstitutionalView ? undefined : activeChapter.navGroup}
        onNavigate={handleNavigate}
      />

      <main id="conteudo-principal" className="flex-1">
        {isInstitutionalView ? (
          <InstitutionalPage
            path={currentPath}
            onBackHome={() => handleNavigate('/')}
          />
        ) : (
          <>
            {/* Ato 01 — Descoberta */}
            <HeroExperience
              onExplorePlatform={() => handleNavigate('/', '#ecossistema')}
            />

            {/* Ato 02 & Ato 03 — Identificação e Transformação */}
            <ProblemAndShift />

            {/* Experiência Principal — White Label Lab */}
            <WhiteLabelLab />

            {/* Ato 04 — Experimentação */}
            <ProductJourney />
            <AIPlayground />
            <RevenueSimulator />
            <SolutionBuilder />
            <IndustryExplorer />
            <MobileAndBrazilian />

            {/* Ato 05 — Decisão */}
            <CredibilityAndOnboarding />
            <CompetitorComparison />
            <PricingAndFAQ />
          </>
        )}
      </main>

      <FinalCTAAndFooter
        onNavigate={handleNavigate}
        onOpenCookiePrefs={() => setShowCookieBanner(true)}
      />

      <OnboardingModal />
      <CookieConsentBar
        visible={showCookieBanner}
        onDecide={() => setShowCookieBanner(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <BrandProvider>
      <AppContent />
    </BrandProvider>
  );
}
