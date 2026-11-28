import React, { useState } from 'react';
import { Check, ChevronDown, ArrowRight } from 'lucide-react';
import { PRICING_SCOPE_TIERS, FAQ_ITEMS } from '../data/graaoContent';
import { useBrand } from '../context/BrandContext';
import { trackEvent } from '../utils/analytics';
import { EditorialReveal } from './ScrollMotion';

export function PricingAndFAQ() {
  const { openModal } = useBrand();
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0].id);

  const toggleFaq = (id: string) => {
    setOpenFaqId((prev) => {
      const next = prev === id ? null : id;
      if (next) trackEvent('faq_opened', { faq_id: id });
      return next;
    });
  };

  return (
    <>
      <section id="planos" className="bg-[#111111] text-[#F5F5F5] py-20 lg:py-28 border-b border-white/10">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
          <EditorialReveal className="max-w-3xl mb-12">
            <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] text-white leading-[1.06] mb-4">
              Escolha como sua agência quer crescer.
            </h2>
            <p className="text-base sm:text-lg text-[#A6A6A6] leading-relaxed">
              As condições comerciais são dimensionadas de acordo com o estágio da operação, número de subcontas, uso de inteligência artificial, volume de mensagens e nível de personalização white label.
            </p>
          </EditorialReveal>

          <div className="graao-pricing-grid mb-12">
            {PRICING_SCOPE_TIERS.map((tier, idx) => (
              <div
                key={tier.id}
                className={`graao-pricing-card ${
                  idx === 1 ? 'graao-pricing-card-featured' : ''
                }`}
              >
                <div>
                  <div className="font-mono text-xs text-[#A6A6A6] mb-2">
                    {idx === 1 ? 'Mais procurado por agências ativas' : `Faixa 0${idx + 1}`}
                  </div>
                  <h3 className="font-display text-2xl sm:text-[1.75rem] font-extrabold tracking-tight text-white mb-2">
                    {tier.name}
                  </h3>
                  <p className="text-xs font-semibold text-[#FF8A4C] mb-3">{tier.audience}</p>
                  <p className="text-sm text-[#A6A6A6] leading-relaxed mb-6">{tier.summary}</p>

                  <div className="space-y-3 pt-5 border-t border-white/10 mb-6 text-xs">
                    <div>
                      <span className="text-[#A6A6A6]">White label:</span>{' '}
                      <span className="text-white font-semibold">{tier.whiteLabelLevel}</span>
                    </div>
                    <div>
                      <span className="text-[#A6A6A6]">Subcontas:</span>{' '}
                      <span className="text-white font-semibold">{tier.subaccountsScope}</span>
                    </div>
                    <div>
                      <span className="text-[#A6A6A6]">IA e mensageria:</span>{' '}
                      <span className="text-white font-semibold">{tier.aiAndMessaging}</span>
                    </div>
                    <div>
                      <span className="text-[#A6A6A6]">Suporte:</span>{' '}
                      <span className="text-white font-semibold">{tier.supportLevel}</span>
                    </div>
                  </div>

                  <ul className="space-y-3 mb-8">
                    {tier.highlights.map((h) => (
                      <li key={h} className="flex items-start gap-3 text-xs sm:text-sm text-[#E5E5E5]">
                        <span className="graao-pricing-check mt-0.5">
                          <Check className="w-3.5 h-3.5 text-[#FF6B1A]" />
                        </span>
                        <span className="leading-snug">{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    trackEvent('plan_selected', { tier: tier.id });
                    openModal('contact', `Consulta de plano: ${tier.name}`);
                  }}
                  className={`w-full inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    idx === 1
                      ? 'bg-[#FF6B1A] text-[#1A1410] hover:bg-[#FF7F38] shadow-[0_8px_24px_-8px_rgba(255,107,26,0.65)]'
                      : 'bg-white text-[#111111] hover:bg-[#FF6B1A] hover:text-[#1A1410]'
                  }`}
                >
                  <span>{tier.ctaLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="rounded-3xl bg-[#1C1C1C] border border-white/10 overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-white/10">
              <h3 className="font-display text-lg font-bold text-white">
                Critérios transparentes de contratação e operação
              </h3>
              <p className="text-xs text-[#A6A6A6] mt-1">
                Consulte os valores vigentes diretamente no atendimento comercial de acordo com a sua necessidade.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-[#A6A6A6] font-mono text-xs">
                    <th className="py-3.5 px-5">Dimensão</th>
                    <th className="py-3.5 px-5">Estrutura Inicial</th>
                    <th className="py-3.5 px-5">Agência em Escala</th>
                    <th className="py-3.5 px-5">Operação Customizada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  <tr>
                    <td className="py-3.5 px-5 font-semibold text-white">Subcontas de clientes</td>
                    <td className="py-3.5 px-5 text-[#D9D9D9]">Pacote inicial</td>
                    <td className="py-3.5 px-5 text-[#D9D9D9]">Capacidade ampliada</td>
                    <td className="py-3.5 px-5 text-[#D9D9D9]">Sob medida</td>
                  </tr>
                  <tr>
                    <td className="py-3.5 px-5 font-semibold text-white">Domínio próprio white label</td>
                    <td className="py-3.5 px-5 text-[#D9D9D9]">Conforme condição</td>
                    <td className="py-3.5 px-5 text-[#1FE5F0] font-semibold">Incluído</td>
                    <td className="py-3.5 px-5 text-[#1FE5F0] font-semibold">Incluído + governança</td>
                  </tr>
                  <tr>
                    <td className="py-3.5 px-5 font-semibold text-white">Custos variáveis (IA / Mensagens)</td>
                    <td className="py-3.5 px-5 text-[#D9D9D9]">Por consumo</td>
                    <td className="py-3.5 px-5 text-[#D9D9D9]">Por consumo</td>
                    <td className="py-3.5 px-5 text-[#D9D9D9]">Negociável por volume</td>
                  </tr>
                  <tr>
                    <td className="py-3.5 px-5 font-semibold text-white">Cancelamento e portabilidade</td>
                    <td className="py-3.5 px-5 text-[#D9D9D9]">Conforme termos vigentes</td>
                    <td className="py-3.5 px-5 text-[#D9D9D9]">Conforme termos vigentes</td>
                    <td className="py-3.5 px-5 text-[#D9D9D9]">Contrato dedicado</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <section id="faq" className="bg-white py-20 lg:py-28 border-b border-[#171717]/9">
        <div className="max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-12">
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-[-0.035em] text-[#1A1A1A] leading-[1.08]">
              Tudo o que você precisa saber antes de começar.
            </h2>
          </div>

          <div className="divide-y divide-[#171717]/10 border-t border-b border-[#171717]/10">
            {FAQ_ITEMS.map((item) => {
              const isOpen = openFaqId === item.id;
              return (
                <div key={item.id}>
                  <h3>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`faq-panel-${item.id}`}
                      id={`faq-btn-${item.id}`}
                      onClick={() => toggleFaq(item.id)}
                      className="w-full py-5 flex items-center justify-between gap-4 text-left text-base sm:text-lg font-display font-bold text-[#1A1A1A] hover:text-[#B8460B] transition-colors cursor-pointer"
                    >
                      <span>{item.question}</span>
                      <ChevronDown
                        className={`w-5 h-5 text-[#5C5C5C] shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-[#FF6B1A]' : ''
                        }`}
                      />
                    </button>
                  </h3>
                  {isOpen && (
                    <div
                      id={`faq-panel-${item.id}`}
                      role="region"
                      aria-labelledby={`faq-btn-${item.id}`}
                      className="pb-5 pr-8 text-sm sm:text-base text-[#5C5C5C] leading-relaxed"
                    >
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
