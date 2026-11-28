import React from 'react';
import { ArrowRight } from 'lucide-react';
import { GraaoWordmark, GraaoMark } from './GraaoSignature';
import { useBrand, getContrastInk } from '../context/BrandContext';
import { trackEvent } from '../utils/analytics';

interface FinalCTAAndFooterProps {
  onNavigate: (path: string, anchor?: string) => void;
  onOpenCookiePrefs: () => void;
}

export function FinalCTAAndFooter({ onNavigate, onOpenCookiePrefs }: FinalCTAAndFooterProps) {
  const { config, openModal } = useBrand();
  const displayAgency = config.agencyName.trim() || 'Sua Agência';
  const accentColor = config.hasCustomized ? config.primaryColor : '#FF6B1A';
  const accentInk = getContrastInk(accentColor);

  return (
    <>
      <section className="bg-[#111111] text-white py-24 lg:py-32 border-b border-white/10">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="graao-glass-dark relative overflow-hidden rounded-3xl border border-white/12 p-8 sm:p-12 lg:p-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-70"
              style={{
                background:
                  'radial-gradient(620px circle at 50% 0%, rgba(255, 107, 26, 0.16), rgba(31, 229, 240, 0.07) 45%, transparent 72%)',
              }}
            />
            <div className="relative lg:col-span-8">
              <div className="inline-flex items-center gap-3 mb-6">
                <GraaoMark className="w-14 h-[26px]" accentColor={accentColor} />
                <span className="font-mono text-xs text-[#A6A6A6]">
                  {config.hasCustomized
                    ? `Preparado para ${displayAgency}`
                    : 'Sua agência. Sua plataforma. Suas regras.'}
                </span>
              </div>

              <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] text-white leading-[1.06] mb-5">
                O próximo nível da sua agência não precisa de mais ferramentas.{' '}
                <span style={{ color: accentColor }}>
                  Precisa da sua própria plataforma.
                </span>
              </h2>

              <p className="text-base sm:text-lg text-[#A6A6A6] leading-relaxed max-w-2xl mb-8">
                Construa novas ofertas, amplie seus serviços, conecte a operação dos seus clientes e descubra novas maneiras de crescer.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    trackEvent('hero_cta_click', { origin: 'final_cta' });
                    openModal('signup');
                  }}
                  className="inline-flex items-center gap-2.5 px-6 min-h-[50px] rounded-full text-sm sm:text-base font-bold transition-opacity hover:opacity-90 cursor-pointer"
                  style={{ backgroundColor: accentColor, color: accentInk }}
                >
                  <span>Criar minha plataforma</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    trackEvent('contact_cta_clicked', { origin: 'final_cta' });
                    openModal('contact');
                  }}
                  className="inline-flex items-center gap-2 px-6 min-h-[50px] rounded-full border border-white/20 text-white text-sm sm:text-base font-bold hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <span>Conversar com a equipe</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-4 flex flex-col items-start lg:items-end">
              <div className="grid grid-cols-3 gap-2.5 w-full max-w-[260px]">
                {[
                  'CRM',
                  'WhatsApp',
                  'IA',
                  'Funis',
                  'Agenda',
                  'Fluxos',
                  'Portal',
                  'Pix',
                  config.hasCustomized ? displayAgency.slice(0, 10) : 'graao',
                ].map((cell, idx) => (
                  <div
                    key={cell}
                    className={`aspect-square rounded-2xl border flex items-center justify-center p-2 text-center font-mono text-[11px] font-semibold ${
                      idx === 8
                        ? 'border-transparent font-bold'
                        : 'bg-[#111111] border-white/12 text-[#D9D9D9]'
                    }`}
                    style={
                      idx === 8
                        ? { backgroundColor: accentColor, color: accentInk }
                        : undefined
                    }
                  >
                    <span className="truncate">{cell}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="bg-[#111111] text-[#A6A6A6] py-16">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-8 pb-12 border-b border-white/10">
            <div>
              <div className="text-xs font-bold text-white mb-4">Plataforma</div>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <a href="#ecossistema" onClick={(e) => { e.preventDefault(); onNavigate('/', '#ecossistema'); }} className="hover:text-white transition-colors">
                    Ecossistema
                  </a>
                </li>
                <li>
                  <a href="#white-label-lab" onClick={(e) => { e.preventDefault(); onNavigate('/', '#white-label-lab'); }} className="hover:text-white transition-colors">
                    White Label Lab
                  </a>
                </li>
                <li>
                  <a href="#ia-aplicada" onClick={(e) => { e.preventDefault(); onNavigate('/', '#ia-aplicada'); }} className="hover:text-white transition-colors">
                    Inteligência Artificial
                  </a>
                </li>
                <li>
                  <a href="#simulador" onClick={(e) => { e.preventDefault(); onNavigate('/', '#simulador'); }} className="hover:text-white transition-colors">
                    Simulador de Receita
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <div className="text-xs font-bold text-white mb-4">Soluções</div>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <a href="#catalogo-ofertas" onClick={(e) => { e.preventDefault(); onNavigate('/', '#catalogo-ofertas'); }} className="hover:text-white transition-colors">
                    Catálogo de Ofertas
                  </a>
                </li>
                <li>
                  <a href="#segmentos" onClick={(e) => { e.preventDefault(); onNavigate('/', '#segmentos'); }} className="hover:text-white transition-colors">
                    Por Segmento
                  </a>
                </li>
                <li>
                  <a href="#novo-modelo" onClick={(e) => { e.preventDefault(); onNavigate('/', '#novo-modelo'); }} className="hover:text-white transition-colors">
                    Para Agências
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <div className="text-xs font-bold text-white mb-4">Empresa</div>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <a href="/sobre" onClick={(e) => { e.preventDefault(); onNavigate('/sobre'); }} className="hover:text-white transition-colors">
                    Sobre o graao
                  </a>
                </li>
                <li>
                  <a href="/seguranca" onClick={(e) => { e.preventDefault(); onNavigate('/seguranca'); }} className="hover:text-white transition-colors">
                    Segurança e LGPD
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <div className="text-xs font-bold text-white mb-4">Recursos</div>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <a href="https://doc.graao.com/" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">
                    Central de ajuda
                  </a>
                </li>
                <li>
                  <a href="#planos" onClick={(e) => { e.preventDefault(); onNavigate('/', '#planos'); }} className="hover:text-white transition-colors">
                    Planos e Escopo
                  </a>
                </li>
                <li>
                  <a href="#faq" onClick={(e) => { e.preventDefault(); onNavigate('/', '#faq'); }} className="hover:text-white transition-colors">
                    Perguntas Frequentes
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <div className="text-xs font-bold text-white mb-4">Suporte</div>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <a href="https://doc.graao.com/suporte/como-pedir-ajuda/" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">
                    Como pedir ajuda
                  </a>
                </li>
                <li>
                  <button type="button" onClick={() => openModal('contact')} className="hover:text-white transition-colors cursor-pointer">
                    Falar com a equipe
                  </button>
                </li>
                <li>
                  <a href="/login" className="hover:text-white transition-colors cursor-pointer">
                    Acessar minha conta
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <div className="text-xs font-bold text-white mb-4">Legal</div>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <a href="/termos" onClick={(e) => { e.preventDefault(); onNavigate('/termos'); }} className="hover:text-white transition-colors">
                    Termos de uso
                  </a>
                </li>
                <li>
                  <a href="/privacidade" onClick={(e) => { e.preventDefault(); onNavigate('/privacidade'); }} className="hover:text-white transition-colors">
                    Política de privacidade
                  </a>
                </li>
                <li>
                  <button type="button" onClick={onOpenCookiePrefs} className="hover:text-white transition-colors cursor-pointer">
                    Preferências de cookies
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <GraaoWordmark darkSurface />
              <span className="text-[#A6A6A6]">
                A plataforma das agências de marketing.
              </span>
            </div>
            <p className="text-[#A6A6A6]">
              © {new Date().getFullYear()} graao. Feito no Brasil com muito ☕, carinho e várias APIs. <span className="rodape-build" data-rodape-build></span>
            </p>
          </div>
        </div>
      </footer>
    </>
  );
}
