import React, { useState } from 'react';
import { Check, ChevronDown, ArrowRight, Users, Layers, Video, GraduationCap, type LucideIcon } from 'lucide-react';
import {
  AGENCY_PLANS,
  COMMUNITY_PERKS,
  ENTERPRISE_PLAN,
  PLAN_MATRIX,
  FAQ_ITEMS,
  planStats,
  signupHref,
} from '../data/graaoContent';
import { useBrand } from '../context/BrandContext';
import { trackEvent } from '../utils/analytics';
import { EditorialReveal } from './ScrollMotion';

const PERK_ICONS: Record<string, LucideIcon> = {
  comunidade: Users,
  setups: Layers,
  call: Video,
  academy: GraduationCap,
};

// Mesma altura para o preço dos planos e o "Sob medida" do Enterprise: o resto dos cartões fica alinhado.
const PRICE_BOX = 'min-h-[3.625rem] flex flex-col justify-end mb-3';

function PlanLines({ lines }: { lines: string[] }) {
  return (
    <ul className="space-y-3 mb-8">
      {lines.map((line) => (
        <li key={line} className="flex items-start gap-3 text-xs sm:text-sm text-[#E5E5E5]">
          <span className="graao-pricing-check mt-0.5">
            <Check className="w-3.5 h-3.5 text-[#FF6B1A]" />
          </span>
          <span className="leading-snug">{line}</span>
        </li>
      ))}
    </ul>
  );
}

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
            <p className="font-mono text-xs text-[#FF8A4C] mb-3">Planos</p>
            <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] text-white leading-[1.06] mb-4">
              Preço em reais. Todas as ferramentas em todos os planos.
            </h2>
            <p className="text-base sm:text-lg text-[#A6A6A6] leading-relaxed">
              O que muda de um plano para o outro é o tamanho da operação e como você revende, com cada limite escrito
              na tabela. Teste qualquer um por 15 dias, sem fidelidade e sem susto com o dólar.
            </p>
          </EditorialReveal>

          <div className="graao-pricing-grid mb-6">
            {AGENCY_PLANS.map((plan) => (
              <div
                key={plan.id}
                className={`graao-pricing-card ${plan.featured ? 'graao-pricing-card-featured' : ''}`}
              >
                <div>
                  <div className={`font-mono text-xs mb-2 ${plan.featured ? 'text-[#FF8A4C]' : 'text-[#A6A6A6]'}`}>
                    {plan.kicker}
                  </div>
                  <h3 className="font-display text-2xl sm:text-[1.75rem] font-extrabold tracking-tight text-white mb-4">
                    {plan.name}
                  </h3>
                  <div className={PRICE_BOX}>
                    <p className="flex items-baseline gap-1.5">
                      <span className="text-sm font-semibold text-[#A6A6A6]">R$</span>
                      <span className="font-display text-5xl font-extrabold tracking-[-0.04em] text-white tabular-nums">
                        {plan.price}
                      </span>
                      <span className="text-sm text-[#A6A6A6]">/mês</span>
                    </p>
                  </div>
                  <p className="text-sm text-[#A6A6A6] leading-relaxed mb-5 xl:min-h-[4.3rem]">{plan.tagline}</p>

                  <ul
                    aria-label={`Tamanho da operação no ${plan.name}`}
                    className="pt-5 border-t border-white/10 mb-5 space-y-1"
                  >
                    {planStats(plan).map((stat) => (
                      <li key={stat.label} className="flex items-baseline gap-2">
                        <span className="font-display text-lg font-extrabold text-[#1FE5F0] tabular-nums">{stat.value}</span>
                        <span className="text-sm text-[#D9D9D9]">{stat.label}</span>
                      </li>
                    ))}
                  </ul>
                  <PlanLines lines={plan.lines} />
                </div>

                <a
                  href={signupHref(plan.id)}
                  onClick={() => trackEvent('plan_selected', { tier: plan.id, price: plan.price })}
                  className={`w-full inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-full text-xs sm:text-sm font-bold transition-all ${
                    plan.featured
                      ? 'bg-[#FF6B1A] text-[#1A1410] hover:bg-[#FF7F38] shadow-[0_8px_24px_-8px_rgba(255,107,26,0.65)]'
                      : 'bg-white text-[#111111] hover:bg-[#FF6B1A] hover:text-[#1A1410]'
                  }`}
                >
                  <span>Começar 15 dias grátis</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
              </div>
            ))}

            <div className="graao-pricing-card">
              <div>
                <div className="font-mono text-xs mb-2 text-[#A6A6A6]">{ENTERPRISE_PLAN.kicker}</div>
                <h3 className="font-display text-2xl sm:text-[1.75rem] font-extrabold tracking-tight text-white mb-4">
                  {ENTERPRISE_PLAN.name}
                </h3>
                <div className={PRICE_BOX}>
                  <p className="font-display text-[2rem] font-extrabold tracking-[-0.035em] text-white leading-none">
                    {ENTERPRISE_PLAN.price}
                  </p>
                  <p className="text-sm text-[#A6A6A6] mt-1.5">{ENTERPRISE_PLAN.priceNote}</p>
                </div>
                <p className="text-sm text-[#A6A6A6] leading-relaxed mb-5 xl:min-h-[4.3rem]">{ENTERPRISE_PLAN.tagline}</p>
                <div className="pt-5 border-t border-white/10">
                  <PlanLines lines={ENTERPRISE_PLAN.lines} />
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  trackEvent('plan_selected', { tier: ENTERPRISE_PLAN.id });
                  openModal('contact', ENTERPRISE_PLAN.contactNote);
                }}
                className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-full text-xs sm:text-sm font-bold transition-all bg-white text-[#111111] hover:bg-[#FF6B1A] hover:text-[#1A1410] cursor-pointer"
              >
                <span>{ENTERPRISE_PLAN.cta}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <p className="mb-16 text-xs sm:text-sm text-[#A6A6A6]">
            Cartão na criação da conta, R$ 0 hoje. Cancele antes do 15º dia e não paga nada. Depois, cancele quando
            quiser, sem multa.
          </p>

          <div className="rounded-3xl border border-[#FF6B1A]/40 bg-[linear-gradient(145deg,rgba(255,107,26,0.10),rgba(28,28,28,0.6))] p-6 sm:p-8 mb-16">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 mb-8">
              <div>
                <p className="font-mono text-xs text-[#FF8A4C] mb-2">Em todos os planos, sem custo a mais</p>
                <h3 className="font-display text-2xl sm:text-3xl font-extrabold tracking-[-0.03em] text-white leading-tight">
                  Você não aprende sozinho. Nem monta do zero.
                </h3>
              </div>
              <p className="text-sm text-[#A6A6A6] max-w-md">
                A ferramenta é metade do caminho. A outra metade é gente que já fez, falando português, todo dia.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {COMMUNITY_PERKS.map((perk) => {
                const Icon = PERK_ICONS[perk.id] ?? Users;
                return (
                  <div key={perk.id} className="rounded-2xl bg-[#111111]/70 border border-white/10 p-5">
                    <span className="inline-flex w-10 h-10 rounded-xl bg-[#FF6B1A]/15 text-[#FF8A4C] items-center justify-center mb-4">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <h4 className="font-display text-base font-bold text-white mb-1.5">{perk.title}</h4>
                    <p className="text-sm text-[#A6A6A6] leading-relaxed">{perk.text}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-3xl bg-[#1C1C1C] border border-white/10 overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-white/10">
              <h3 className="font-display text-lg font-bold text-white">O que muda de um plano para o outro</h3>
              <p className="text-xs text-[#A6A6A6] mt-1">
                As ferramentas de cada subconta são as mesmas nos três planos. As cotas do mês somam todas as
                subcontas, e o que passar delas sai da carteira da agência.
              </p>
            </div>
            <div className="overflow-x-auto" role="region" aria-label="Comparação entre os planos" tabIndex={0}>
              <table className="w-full min-w-[560px] text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-[#A6A6A6] font-mono text-xs">
                    <th scope="col" className="py-3.5 px-5 font-medium">
                      <span className="sr-only">Limite ou recurso</span>
                    </th>
                    {AGENCY_PLANS.map((plan) => (
                      <th
                        key={plan.id}
                        scope="col"
                        className={`py-3.5 px-5 font-medium ${plan.featured ? 'text-[#FF8A4C]' : ''}`}
                      >
                        {plan.name} · R$ {plan.price}
                      </th>
                    ))}
                  </tr>
                </thead>
                {PLAN_MATRIX.map((group) => (
                  <tbody key={group.title} className="divide-y divide-white/8 border-b border-white/10 last:border-b-0">
                    <tr>
                      <th
                        scope="rowgroup"
                        colSpan={AGENCY_PLANS.length + 1}
                        className="pt-5 pb-2.5 px-5 font-mono text-xs font-medium text-[#FF8A4C]"
                      >
                        {group.title}
                      </th>
                    </tr>
                    {group.rows.map((row) => (
                      <tr key={row.label}>
                        <th scope="row" className="py-3.5 px-5 font-semibold text-white">
                          {row.label}
                        </th>
                        {row.values.map((value, idx) => (
                          <td key={AGENCY_PLANS[idx].id} className="py-3.5 px-5 text-[#D9D9D9] tabular-nums">
                            {value === 'sim' ? (
                              <span className="inline-flex items-center gap-1.5 text-[#1FE5F0] font-semibold">
                                <Check className="w-4 h-4" aria-hidden="true" /> Incluído
                              </span>
                            ) : value === 'não' ? (
                              <span className="text-[#6B6B6B]">—<span className="sr-only">Não incluído</span></span>
                            ) : (
                              value
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                ))}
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
