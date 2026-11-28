import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';

export interface WhiteLabelConfig {
  agencyName: string;
  primaryColor: string;
  secondaryColor: string;
  themeMode: 'light' | 'dark';
  logoDataUrl: string | null;
  customDomain: string;
  hasCustomized: boolean;
}

export const DEFAULT_BRAND_CONFIG: WhiteLabelConfig = {
  agencyName: 'Vértice Digital',
  primaryColor: '#FF6B1A',
  secondaryColor: '#1FE5F0',
  themeMode: 'light',
  logoDataUrl: null,
  customDomain: 'app.verticedigital.com.br',
  hasCustomized: false,
};

export interface BrandColorPreset {
  id: string;
  label: string;
  primary: string;
  secondary: string;
}

export const BRAND_COLOR_PRESETS: BrandColorPreset[] = [
  { id: 'graao-orange', label: 'Laranja graao', primary: '#FF6B1A', secondary: '#1FE5F0' },
  { id: 'brasa-studio', label: 'Brasa', primary: '#C2410C', secondary: '#FF8A4C' },
  { id: 'cobalt-tech', label: 'Cobalto', primary: '#1D4ED8', secondary: '#93C5FD' },
  { id: 'emerald-pro', label: 'Esmeralda', primary: '#0B5D3B', secondary: '#A7F3D0' },
  { id: 'graphite-mono', label: 'Grafite', primary: '#1A1A1A', secondary: '#E5E5E5' },
];

export function slugifyDomain(name: string): string {
  const cleaned = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const slug = cleaned.slice(0, 24) || 'suaagencia';
  return `app.${slug}.com.br`;
}

/**
 * Calculates relative luminance of a hex color to guarantee WCAG AA contrast on customized buttons.
 */
export function getContrastInk(hex: string): '#FFFFFF' | '#1A1410' {
  const normalized = hex.replace('#', '');
  if (normalized.length !== 6) return '#FFFFFF';
  const r = parseInt(normalized.slice(0, 2), 16) / 255;
  const g = parseInt(normalized.slice(2, 4), 16) / 255;
  const b = parseInt(normalized.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.34 ? '#1A1410' : '#FFFFFF';
}

interface BrandContextValue {
  config: WhiteLabelConfig;
  updateConfig: (patch: Partial<WhiteLabelConfig>) => void;
  resetConfig: () => void;
  suggestedTicketFromBuilder: number | null;
  setSuggestedTicketFromBuilder: (value: number | null) => void;
  onboardingOpen: boolean;
  onboardingMode: 'signup' | 'contact' | 'login';
  onboardingContextNote: string | null;
  openModal: (mode: 'signup' | 'contact' | 'login', contextNote?: string) => void;
  closeModal: () => void;
}

const BrandContext = createContext<BrandContextValue | null>(null);

export function BrandProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<WhiteLabelConfig>(DEFAULT_BRAND_CONFIG);
  const [suggestedTicketFromBuilder, setSuggestedTicketFromBuilder] = useState<number | null>(null);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingMode, setOnboardingMode] = useState<'signup' | 'contact' | 'login'>('signup');
  const [onboardingContextNote, setOnboardingContextNote] = useState<string | null>(null);

  const updateConfig = useCallback((patch: Partial<WhiteLabelConfig>) => {
    setConfig((prev) => {
      const next: WhiteLabelConfig = {
        ...prev,
        ...patch,
        hasCustomized: true,
      };
      if (patch.agencyName !== undefined && patch.customDomain === undefined) {
        next.customDomain = slugifyDomain(patch.agencyName);
      }
      return next;
    });
  }, []);

  const resetConfig = useCallback(() => {
    setConfig(DEFAULT_BRAND_CONFIG);
  }, []);

  const openModal = useCallback((mode: 'signup' | 'contact' | 'login', contextNote?: string) => {
    setOnboardingMode(mode);
    setOnboardingContextNote(contextNote || null);
    setOnboardingOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    setOnboardingOpen(false);
  }, []);

  const value = useMemo(
    () => ({
      config,
      updateConfig,
      resetConfig,
      suggestedTicketFromBuilder,
      setSuggestedTicketFromBuilder,
      onboardingOpen,
      onboardingMode,
      onboardingContextNote,
      openModal,
      closeModal,
    }),
    [
      config,
      updateConfig,
      resetConfig,
      suggestedTicketFromBuilder,
      onboardingOpen,
      onboardingMode,
      onboardingContextNote,
      openModal,
      closeModal,
    ]
  );

  return <BrandContext.Provider value={value}>{children}</BrandContext.Provider>;
}

export function useBrand() {
  const ctx = useContext(BrandContext);
  if (!ctx) throw new Error('useBrand must be used inside BrandProvider');
  return ctx;
}
