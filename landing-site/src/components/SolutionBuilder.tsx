import React, { useState } from 'react';
import { Check, ArrowRight, Calculator } from 'lucide-react';
import { SELLABLE_SOLUTIONS, BUILDER_MODULES } from '../data/graaoContent';
import { useBrand } from '../context/BrandContext';
import { trackEvent } from '../utils/analytics';
import { EditorialReveal } from './ScrollMotion';

export function SolutionBuilder() {
  const { setSuggestedTicketFromBuilder } = useBrand();
  const [selectedModules, setSelectedModules] = useState<string[]>(['crm', 'whatsapp', 'ia', 'agenda']);
  const [activeCatalogId, setActiveCatalogId] = useState<string>(SELLABLE_SOLUTIONS[0].id);

  const toggleModule = (id: string) => {
    trackEvent('solution_builder_started', { module: id });
    setSelectedModules((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((item) => item !== id) : prev) : [...prev, id]
    );
  };

  const activeModulesList = BUILDER_MODULES.filter((m) => selectedModules.includes(m.id));
  const illustrativeMonthlyTicket = activeModulesList.reduce((acc, m) => acc + m.illustrativeWeight, 0);

  const generateOfferTitle = () => {
    if (selectedModules.includes('ia') && selectedModules.includes('whatsapp') && selectedModules.includes('crm')) {
      return 'Solução de atendimento inteligente e gestão comercial';
    }
    if (selectedModules.includes('sites') && selectedModules.includes('workflows')) {
      return 'Infraestrutura de captação e automação de funil';
    }
    if (selectedModules.includes('agenda') && selectedModules.includes('reputacao')) {
      return 'Suite de agendamento e relacionamento local';
    }
    return `Pacote modular com ${activeModulesList.length} frentes integradas`;
  };

  const handleSendToSimulator = () => {
    trackEvent('solution_builder_completed', { modules_count: activeModulesList.length });
    setSuggestedTicketFromBuilder(illustrativeMonthlyTicket);
    const simEl = document.getElementById('simulador');
    if (simEl) simEl.scrollIntoView({ behavior: 'smooth' });
  };

  const activeSolution =
    SELLABLE_SOLUTIONS.find((s) => s.id === activeCatalogId) || SELLABLE_SOLUTIONS[0];

  return (
    <section id="catalogo-ofertas" className="bg-white py-20 lg:py-28 border-b border-[#171717]/9">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
        <EditorialReveal className="max-w-3xl mb-12">
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] text-[#1A1A1A] leading-[1.06] mb-4">
            Não sabe o que vender utilizando o graao? Nós temos algumas ideias.
          </h2>
          <p className="text-base sm:text-lg text-[#5C5C5C] leading-relaxed">
            Transforme funcionalidades em soluções que seus clientes conseguem entender, contratar e utilizar no dia a dia.
          </p>
        </EditorialReveal>

        <div className="rounded-3xl bg-[#111111] text-white p-6 sm:p-8 mb-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7">
              <div className="font-mono text-xs text-[#1FE5F0] mb-2">Solution Builder</div>
              <h3 className="font-display text-xl sm:text-2xl font-bold text-white mb-2">
                Combine módulos e monte uma possível oferta comercial
              </h3>
              <p className="text-xs sm:text-sm text-[#A6A6A6] mb-5">
                Selecione as ferramentas que deseja empacotar para seus clientes e envie a sugestão de mensalidade para o simulador de receita.
              </p>

              <div className="flex flex-wrap gap-2">
                {BUILDER_MODULES.map((mod) => {
                  const selected = selectedModules.includes(mod.id);
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => toggleModule(mod.id)}
                      aria-pressed={selected}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#FF6B1A] text-[#1A1410] border-[#FF6B1A]'
                          : 'bg-[#1C1C1C] text-[#E5E5E5] border-white/12 hover:border-white/30'
                      }`}
                    >
                      {selected && <Check className="w-3.5 h-3.5" />}
                      <span>{mod.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl bg-[#1C1C1C] border border-white/12 p-5 sm:p-6">
              <div className="text-[11px] font-mono text-[#A6A6A6]">Oferta montada</div>
              <div className="font-display text-lg font-bold text-white mt-1 mb-2">
                {generateOfferTitle()}
              </div>
              <div className="text-xs text-[#A6A6A6] mb-4">
                Composição: {activeModulesList.map((m) => m.label).join(' + ')}
              </div>

              <div className="pt-4 border-t border-white/10 flex items-baseline justify-between gap-2 mb-4">
                <div>
                  <div className="text-[11px] text-[#A6A6A6]">Sugestão ilustrativa de cobrança</div>
                  <div className="font-display text-2xl font-extrabold text-[#FF6B1A] tabular-nums">
                    R$ {illustrativeMonthlyTicket}/mês
                  </div>
                </div>
                <span className="text-[10px] font-mono text-[#A6A6A6]">Não vinculante</span>
              </div>

              <button
                type="button"
                onClick={handleSendToSimulator}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-white text-[#1A1A1A] text-xs font-bold hover:bg-[#FF6B1A] hover:text-[#1A1410] transition-colors cursor-pointer"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Simular esta oferta no calculador</span>
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
            {SELLABLE_SOLUTIONS.map((sol) => {
              const selected = sol.id === activeCatalogId;
              return (
                <button
                  key={sol.id}
                  type="button"
                  onClick={() => setActiveCatalogId(sol.id)}
                  className={`text-left px-4 py-3 rounded-2xl border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                    selected
                      ? 'bg-[#111111] text-white border-[#111111]'
                      : 'bg-[#FAFAFA] text-[#1A1A1A] border-[#171717]/10 hover:bg-[#F4F4F4]'
                  }`}
                >
                  <span className="font-display text-sm font-bold">{sol.name}</span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      selected ? 'text-[#FF8A4C]' : 'text-[#5C5C5C]'
                    }`}
                  >
                    Ex: R$ {sol.illustrativePrice}/mês
                  </span>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 rounded-3xl border border-[#171717]/10 bg-[#FAFAFA] p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#171717]/10 mb-6">
              <div>
                <div className="font-mono text-xs font-semibold text-[#B8460B]">Modelo comercializável</div>
                <h3 className="font-display text-2xl font-bold text-[#1A1A1A] mt-0.5">
                  {activeSolution.name}
                </h3>
              </div>
              <div className="text-right">
                <div className="text-[11px] font-mono text-[#5C5C5C]">Exemplo ilustrativo ao cliente final</div>
                <div className="font-display text-xl font-extrabold text-[#1A1A1A] tabular-nums">
                  R$ {activeSolution.illustrativePrice}/mês
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
              <div>
                <div className="text-xs font-bold text-[#1A1A1A] mb-1">Problema resolvido</div>
                <p className="text-sm text-[#5C5C5C] leading-relaxed">{activeSolution.problem}</p>
              </div>
              <div>
                <div className="text-xs font-bold text-[#1A1A1A] mb-1">Público indicado</div>
                <p className="text-sm text-[#5C5C5C] leading-relaxed">{activeSolution.audience}</p>
              </div>
              <div>
                <div className="text-xs font-bold text-[#1A1A1A] mb-1">Benefício comercial para a agência</div>
                <p className="text-sm text-[#5C5C5C] leading-relaxed">{activeSolution.benefit}</p>
              </div>
              <div>
                <div className="text-xs font-bold text-[#1A1A1A] mb-1">Exemplo de configuração</div>
                <p className="text-sm text-[#5C5C5C] leading-relaxed">{activeSolution.setupExample}</p>
              </div>
            </div>

            <div className="pt-4 border-t border-[#171717]/10 flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs text-[#5C5C5C]">
                <span className="font-bold text-[#1A1A1A]">Ferramentas:</span>{' '}
                {activeSolution.tools.join(' · ')}
              </div>

              <button
                type="button"
                onClick={() => {
                  setSuggestedTicketFromBuilder(activeSolution.illustrativePrice);
                  const simEl = document.getElementById('simulador');
                  if (simEl) simEl.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B8460B] hover:underline underline-offset-4 cursor-pointer"
              >
                <span>Testar este ticket no simulador</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <p className="mt-4 text-[11px] text-[#5C5C5C]">
              Os valores exibidos são referências ilustrativas para precificação da sua agência ao cliente final, não representando preços oficiais da graao.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
