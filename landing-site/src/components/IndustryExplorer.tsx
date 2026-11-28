import React, { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { INDUSTRY_PROFILES } from '../data/graaoContent';
import { useBrand } from '../context/BrandContext';
import { trackEvent } from '../utils/analytics';
import { EditorialReveal } from './ScrollMotion';

export function IndustryExplorer() {
  const { openModal } = useBrand();
  const [selectedId, setSelectedId] = useState(INDUSTRY_PROFILES[0].id);
  const current =
    INDUSTRY_PROFILES.find((ind) => ind.id === selectedId) || INDUSTRY_PROFILES[0];

  return (
    <section id="segmentos" className="bg-[#FAFAFA] py-20 lg:py-28 border-b border-[#171717]/9">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
        <EditorialReveal className="max-w-3xl mb-10">
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] text-[#1A1A1A] leading-[1.06] mb-4">
            Uma infraestrutura. Inúmeras possibilidades de negócio.
          </h2>
          <p className="text-base sm:text-lg text-[#5C5C5C] leading-relaxed">
            Adapte funis, automações e agentes de IA para diferentes nichos atendidos pela sua agência, mantendo tudo organizado em subcontas dedicadas.
          </p>
        </EditorialReveal>

        <div className="flex flex-wrap gap-2 mb-8" role="tablist" aria-label="Segmentos atendidos">
          {INDUSTRY_PROFILES.map((ind) => {
            const active = ind.id === selectedId;
            return (
              <button
                key={ind.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSelectedId(ind.id);
                  trackEvent('industry_selected', { industry: ind.id });
                }}
                className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#FF6B1A] text-[#1A1410] border-[#FF6B1A]'
                    : 'bg-white text-[#5C5C5C] border-[#171717]/12 hover:text-[#1A1A1A]'
                }`}
              >
                {ind.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 rounded-3xl bg-white border border-[#171717]/10 p-6 sm:p-8">
          <div className="lg:col-span-6 space-y-5">
            <div>
              <div className="font-mono text-xs text-[#5C5C5C]">{current.sampleBusiness}</div>
              <h3 className="font-display text-2xl font-bold text-[#1A1A1A] mt-1">
                {current.headline}
              </h3>
            </div>

            <div>
              <div className="text-xs font-bold text-[#1A1A1A] mb-1">Necessidade comercial</div>
              <p className="text-sm sm:text-base text-[#5C5C5C] leading-relaxed">
                {current.commercialNeed}
              </p>
            </div>

            <div>
              <div className="text-xs font-bold text-[#1A1A1A] mb-2.5">
                Funcionalidades recomendadas
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {current.recommendedModules.map((mod) => (
                  <div
                    key={mod}
                    className="flex items-center gap-2 text-xs sm:text-sm text-[#1A1A1A] bg-[#FAFAFA] px-3 py-2 rounded-xl border border-[#171717]/8"
                  >
                    <Check className="w-3.5 h-3.5 text-[#FF6B1A] shrink-0" />
                    <span>{mod}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => openModal('signup', `Interesse em soluções para ${current.label}`)}
                className="inline-flex items-center gap-2 px-6 min-h-[48px] rounded-full bg-[#FF6B1A] text-[#1A1410] text-xs sm:text-sm font-bold hover:bg-[#FF7F38] transition-colors cursor-pointer"
              >
                <span>{current.contextualCta}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 flex flex-col justify-between rounded-2xl bg-[#111111] text-white p-6">
            <div>
              <div className="font-mono text-xs text-[#1FE5F0] mb-4">
                Fluxo operacional do segmento
              </div>
              <div className="flex flex-wrap items-center gap-2 mb-8">
                {current.workflowChain.map((step, i) => (
                  <React.Fragment key={step}>
                    <span className="px-3 py-2 rounded-xl bg-[#1C1C1C] border border-white/12 text-xs font-semibold text-white">
                      {step}
                    </span>
                    {i < current.workflowChain.length - 1 && (
                      <ArrowRight className="w-3.5 h-3.5 text-[#FF6B1A] shrink-0" />
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[#1C1C1C] border border-white/10">
              <div className="text-xs font-bold text-white mb-1.5">
                Exemplo de automação aplicada
              </div>
              <p className="text-xs sm:text-sm text-[#A6A6A6] leading-relaxed">
                {current.automationExample}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
