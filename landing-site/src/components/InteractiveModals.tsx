import React, { useState, useEffect } from 'react';
import { X, Check, ArrowRight } from 'lucide-react';
import { useBrand } from '../context/BrandContext';
import { trackEvent, setAnalyticsConsent } from '../utils/analytics';

export function OnboardingModal() {
  const {
    onboardingOpen,
    onboardingMode,
    onboardingContextNote,
    closeModal,
    config,
  } = useBrand();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [reuseBrand, setReuseBrand] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setSubmitted(false);
    setErrorMsg(null);
  }, [onboardingOpen, onboardingMode]);

  useEffect(() => {
    if (!onboardingOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onboardingOpen, closeModal]);

  if (!onboardingOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!name.trim() || name.trim().length < 2) {
      setErrorMsg('Informe seu nome ou o nome da agência.');
      return;
    }
    if (!emailRegex.test(email.trim())) {
      setErrorMsg('Informe um e-mail corporativo válido.');
      return;
    }

    if (onboardingMode === 'signup') {
      trackEvent('signup_started');
      trackEvent('signup_completed', { reuse_white_label: reuseBrand && config.hasCustomized });
    } else if (onboardingMode === 'contact') {
      trackEvent('contact_cta_clicked', { form_submitted: true });
    }

    setSubmitted(true);
  };

  const titles = {
    signup: 'Criar minha plataforma no graao',
    contact: 'Conversar com a equipe graao',
    login: 'Acessar ambiente da agência',
  };

  return (
    <div
      data-lenis-prevent
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111111]/75 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className="w-full max-w-lg rounded-3xl bg-white border border-[#171717]/15 p-6 sm:p-8 shadow-2xl relative">
        <button
          type="button"
          onClick={closeModal}
          aria-label="Fechar janela"
          className="absolute top-4 right-4 p-2 rounded-full text-[#5C5C5C] hover:text-[#1A1A1A] hover:bg-[#F4F4F4] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {onboardingMode === 'login' ? (
          <div>
            <p className="text-xs font-bold text-[#B8460B] mb-2">Acesso à plataforma</p>
            <h2 id="modal-title" className="font-display text-2xl font-extrabold text-[#1A1A1A] mb-3">
              {titles.login}
            </h2>
            <p className="text-sm text-[#5C5C5C] leading-relaxed mb-6">
              Se você já possui uma operação ativa no graao, entre com a conta Google da agência diretamente no portal oficial ou pelo domínio personalizado configurado.
            </p>
            <div className="space-y-3">
              <a
                href="https://www.graao.com/login"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-full bg-[#FF6B1A] text-[#1A1410] text-sm font-bold hover:bg-[#FF7F38] transition-colors"
              >
                <span>Entrar em graao.com/login</span>
                <ArrowRight className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={closeModal}
                className="w-full py-2.5 px-5 rounded-full border border-[#171717]/15 text-sm font-semibold text-[#5C5C5C] hover:text-[#1A1A1A] cursor-pointer"
              >
                Continuar explorando o site
              </button>
            </div>
          </div>
        ) : submitted ? (
          <div className="py-4">
            <div className="w-10 h-10 rounded-full bg-[#FF6B1A] text-[#1A1410] flex items-center justify-center mb-4">
              <Check className="w-5 h-5" />
            </div>
            <h2 id="modal-title" className="font-display text-2xl font-extrabold text-[#1A1A1A] mb-2">
              Solicitação registrada nesta demonstração
            </h2>
            <p className="text-sm text-[#5C5C5C] leading-relaxed mb-5">
              Os dados inseridos foram validados localmente neste ambiente de preview. Para acessar com sua conta Google ou falar com o atendimento oficial do graao, acesse{' '}
              <a
                href="https://www.graao.com/login"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-[#B8460B] underline underline-offset-2"
              >
                graao.com/login
              </a>
              .
            </p>
            {reuseBrand && config.hasCustomized && (
              <div className="p-3.5 rounded-2xl bg-[#FAFAFA] border border-[#171717]/10 text-xs text-[#5C5C5C] mb-5">
                Preferência visual preservada localmente: <strong className="text-[#1A1A1A]">{config.agencyName}</strong> ({config.primaryColor}).
              </div>
            )}
            <button
              type="button"
              onClick={closeModal}
              className="w-full py-3 rounded-full bg-[#1A1A1A] text-white text-sm font-bold cursor-pointer"
            >
              Fechar
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <p className="text-xs font-bold text-[#B8460B] mb-1.5">
                {onboardingMode === 'signup' ? 'Início da operação' : 'Atendimento consultivo'}
              </p>
              <h2 id="modal-title" className="font-display text-2xl font-extrabold text-[#1A1A1A]">
                {titles[onboardingMode]}
              </h2>
              {onboardingContextNote && (
                <p className="text-xs font-mono text-[#5C5C5C] mt-1.5">{onboardingContextNote}</p>
              )}
            </div>

            <div>
              <label htmlFor="modal-name" className="block text-xs font-bold text-[#1A1A1A] mb-1">
                Nome ou agência
              </label>
              <input
                id="modal-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Marina / Vértice Digital"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#171717]/15 bg-[#FAFAFA] text-sm text-[#1A1A1A]"
              />
            </div>

            <div>
              <label htmlFor="modal-email" className="block text-xs font-bold text-[#1A1A1A] mb-1">
                E-mail corporativo
              </label>
              <input
                id="modal-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@suaagencia.com.br"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#171717]/15 bg-[#FAFAFA] text-sm text-[#1A1A1A]"
              />
            </div>

            <div>
              <label htmlFor="modal-whatsapp" className="block text-xs font-bold text-[#1A1A1A] mb-1">
                WhatsApp (opcional)
              </label>
              <input
                id="modal-whatsapp"
                type="tel"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="(11) 99999-9999"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#171717]/15 bg-[#FAFAFA] text-sm text-[#1A1A1A]"
              />
            </div>

            {config.hasCustomized && (
              <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-[#FAFAFA] border border-[#171717]/10 text-xs text-[#5C5C5C] cursor-pointer">
                <input
                  type="checkbox"
                  checked={reuseBrand}
                  onChange={(e) => setReuseBrand(e.target.checked)}
                  className="mt-0.5 accent-[#FF6B1A]"
                />
                <span>
                  Aproveitar o nome (<strong className="text-[#1A1A1A]">{config.agencyName}</strong>) e as cores escolhidas no White Label Lab como referência de configuração inicial.
                </span>
              </label>
            )}

            {errorMsg && (
              <p role="alert" className="text-xs text-[#C81E4B] bg-[#FDEBEF] border border-[#C81E4B]/25 rounded-xl p-2.5">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-full bg-[#FF6B1A] text-[#1A1410] text-sm font-bold hover:bg-[#FF7F38] transition-colors cursor-pointer"
            >
              <span>
                {onboardingMode === 'signup' ? 'Avançar para criação' : 'Enviar solicitação'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

interface CookieBannerProps {
  visible: boolean;
  onDecide: (choice: 'accepted' | 'essential_only') => void;
}

export function CookieConsentBar({ visible, onDecide }: CookieBannerProps) {
  if (!visible) return null;

  return (
    <aside
      aria-label="Preferências de privacidade"
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-md z-40 rounded-2xl bg-[#111111] text-white border border-white/15 p-4 shadow-xl"
    >
      <div className="text-xs text-[#D9D9D9] leading-relaxed mb-3">
        Utilizamos armazenamento essencial para funcionamento das simulações e, mediante consentimento, eventos anônimos de navegação sem dados pessoais.
      </div>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            setAnalyticsConsent('essential_only');
            onDecide('essential_only');
          }}
          className="px-3.5 py-1.5 rounded-full border border-white/15 text-xs text-[#A6A6A6] hover:text-white cursor-pointer"
        >
          Apenas essenciais
        </button>
        <button
          type="button"
          onClick={() => {
            setAnalyticsConsent('accepted');
            onDecide('accepted');
          }}
          className="px-4 py-1.5 rounded-full bg-[#FF6B1A] text-[#1A1410] text-xs font-bold hover:bg-[#FF7F38] cursor-pointer"
        >
          Aceitar
        </button>
      </div>
    </aside>
  );
}
