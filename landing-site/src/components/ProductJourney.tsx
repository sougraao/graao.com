import React, { useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Check, ArrowRight } from 'lucide-react';
import { JOURNEY_STAGES } from '../data/graaoContent';
import { EditorialReveal } from './ScrollMotion';
import { trackEvent } from '../utils/analytics';

export function ProductJourney() {
  const prefersReducedMotion = useReducedMotion();
  const [activeId, setActiveId] = useState<(typeof JOURNEY_STAGES)[number]['id']>('atraia');
  const activeStage = JOURNEY_STAGES.find((s) => s.id === activeId) || JOURNEY_STAGES[0];
  const currentIdx = JOURNEY_STAGES.findIndex((s) => s.id === activeId);
  const nextStage = JOURNEY_STAGES[(currentIdx + 1) % JOURNEY_STAGES.length];

  const handleSelectStage = (id: (typeof JOURNEY_STAGES)[number]['id']) => {
    setActiveId(id);
    trackEvent('product_journey_interacted', { stage: id });
  };

  return (
    <section id="ecossistema" className="bg-white py-20 lg:py-28 border-b border-[#171717]/9">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
        <EditorialReveal className="max-w-3xl mb-12">
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] text-[#1A1A1A] leading-[1.06] mb-4">
            Do primeiro contato à próxima compra.
          </h2>
          <p className="text-base sm:text-lg text-[#5C5C5C] leading-relaxed">
            Uma plataforma para acompanhar diferentes etapas da jornada comercial dos seus clientes, com cada módulo compartilhando o mesmo histórico.
          </p>
        </EditorialReveal>

        <div
          className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mb-8"
          role="tablist"
          aria-label="Etapas da jornada comercial"
        >
          {JOURNEY_STAGES.map((stage) => {
            const selected = stage.id === activeId;
            return (
              <button
                key={stage.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => handleSelectStage(stage.id)}
                className={`text-left p-4 rounded-2xl border transition-all duration-200 cursor-pointer ${
                  selected
                    ? 'bg-[#111111] text-white border-[#111111]'
                    : 'bg-[#FAFAFA] text-[#1A1A1A] border-[#171717]/10 hover:bg-[#F4F4F4]'
                }`}
              >
                <div
                  className={`font-mono text-xs mb-1 ${
                    selected ? 'text-[#FF6B1A]' : 'text-[#5C5C5C]'
                  }`}
                >
                  {stage.step}
                </div>
                <div className="font-display text-base font-bold">{stage.label}</div>
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeStage.id}
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch rounded-3xl border border-[#171717]/10 bg-[#FAFAFA] p-6 sm:p-8"
          >
            <div className="lg:col-span-5 flex flex-col justify-between">
              <div>
                <div className="font-mono text-xs font-semibold text-[#B8460B] mb-2">
                  Etapa {activeStage.step} · {activeStage.label}
                </div>
                <h3 className="font-display text-2xl font-bold text-[#1A1A1A] mb-3">
                  {activeStage.headline}
                </h3>
                <p className="text-sm sm:text-base text-[#5C5C5C] leading-relaxed mb-6">
                  {activeStage.summary}
                </p>
              </div>

              <div>
                <div className="text-xs font-bold text-[#1A1A1A] mb-3">
                  Recursos integrados nesta etapa
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {activeStage.tools.map((tool) => (
                    <div
                      key={tool}
                      className="flex items-center gap-2 text-xs sm:text-sm text-[#1A1A1A] bg-white px-3 py-2 rounded-xl border border-[#171717]/8"
                    >
                      <Check className="w-3.5 h-3.5 text-[#FF6B1A] shrink-0" />
                      <span className="truncate">{tool}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col">
              <div className="flex-1 rounded-2xl bg-white border border-[#171717]/10 p-5 sm:p-6 flex flex-col justify-between">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#171717]/8">
                  <div>
                    <div className="font-display text-sm font-bold text-[#1A1A1A]">
                      {activeStage.previewTitle}
                    </div>
                    <div className="text-xs text-[#5C5C5C]">{activeStage.previewSubtitle}</div>
                  </div>
                  <span className="font-mono text-[11px] text-[#00727C]">Simulação conectada</span>
                </div>

                <div className="my-6">
                  {activeStage.id === 'atraia' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                      <div className="p-4 rounded-2xl bg-[#FAFAFA] border border-[#171717]/10 space-y-2.5">
                        <div className="text-xs font-bold text-[#1A1A1A]">Página de captura</div>
                        <div className="h-7 rounded-lg bg-white border border-[#171717]/10 px-2.5 flex items-center text-[11px] text-[#5C5C5C]">
                          Nome: Camila Duarte
                        </div>
                        <div className="h-7 rounded-lg bg-white border border-[#171717]/10 px-2.5 flex items-center text-[11px] text-[#5C5C5C]">
                          WhatsApp: (11) 99999-0000
                        </div>
                        <div className="py-2 rounded-full bg-[#FF6B1A] text-[#1A1410] text-center text-[11px] font-bold">
                          Solicitar diagnóstico
                        </div>
                      </div>
                      <div className="space-y-2 text-xs text-[#5C5C5C]">
                        <div className="font-bold text-[#1A1A1A]">Ação imediata na plataforma:</div>
                        <p>O contato entra no CRM com a origem da campanha UTM preservada e aciona a etapa de conversa sem exportação manual.</p>
                      </div>
                    </div>
                  )}

                  {activeStage.id === 'converse' && (
                    <div className="space-y-3 text-xs">
                      <div className="flex items-center justify-between p-3 rounded-xl bg-[#FAFAFA] border border-[#171717]/10">
                        <div>
                          <span className="font-bold text-[#1A1A1A]">Camila Duarte</span>
                          <span className="text-[#5C5C5C] ml-2">· Origem: Landing Page Diagnóstico</span>
                        </div>
                        <span className="font-mono text-[11px] text-[#B8460B] font-semibold">WhatsApp</span>
                      </div>
                      <div className="p-3 rounded-xl border border-[#171717]/10 text-[#1A1A1A]">
                        Agente de IA iniciou o acolhimento e coletou horário preferencial antes de transferir para o consultor.
                      </div>
                    </div>
                  )}

                  {activeStage.id === 'venda' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#171717]/10">
                        <div className="text-[#5C5C5C] mb-1">1. Qualificado</div>
                        <div className="font-bold text-[#1A1A1A]">Camila Duarte</div>
                      </div>
                      <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#171717]/10">
                        <div className="text-[#5C5C5C] mb-1">2. Agenda marcada</div>
                        <div className="font-bold text-[#1A1A1A]">Quinta · 14h30</div>
                      </div>
                      <div className="p-3 rounded-xl bg-[#FF6B1A] text-[#1A1410]">
                        <div className="text-[#1A1410]/80 mb-1">3. Proposta + Pix</div>
                        <div className="font-bold">Contrato enviado</div>
                      </div>
                    </div>
                  )}

                  {activeStage.id === 'automatize' && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 text-xs">
                      <div className="flex-1 p-3 rounded-xl bg-[#FAFAFA] border border-[#171717]/10">
                        <div className="font-mono text-[10px] text-[#5C5C5C]">Gatilho</div>
                        <div className="font-bold text-[#1A1A1A] mt-0.5">Proposta aberta</div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#5C5C5C] hidden sm:block shrink-0" />
                      <div className="flex-1 p-3 rounded-xl bg-[#FAFAFA] border border-[#171717]/10">
                        <div className="font-mono text-[10px] text-[#5C5C5C]">Condição</div>
                        <div className="font-bold text-[#1A1A1A] mt-0.5">Aguarda 24 horas</div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#5C5C5C] hidden sm:block shrink-0" />
                      <div className="flex-1 p-3 rounded-xl bg-[#111111] text-white">
                        <div className="font-mono text-[10px] text-[#FF8A4C]">Ação</div>
                        <div className="font-bold mt-0.5">Follow-up contextual</div>
                      </div>
                    </div>
                  )}

                  {activeStage.id === 'fidelize' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#171717]/10">
                        <div className="font-bold text-[#1A1A1A]">Convite de avaliação</div>
                        <p className="text-[#5C5C5C] mt-1">
                          Disparo automático após conclusão de serviço para fortalecer a presença local.
                        </p>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#171717]/10">
                        <div className="font-bold text-[#1A1A1A]">Área de membros & portal</div>
                        <p className="text-[#5C5C5C] mt-1">
                          Acesso liberado para treinamentos, comunidade e acompanhamento contínuo.
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#171717]/8 text-xs text-[#5C5C5C]">
                  <button
                    type="button"
                    onClick={() => handleSelectStage(nextStage.id)}
                    className="inline-flex items-center gap-1.5 font-bold text-[#B8460B] hover:underline underline-offset-4 cursor-pointer"
                  >
                    <span>Próxima etapa: {nextStage.label}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <div className="flex items-center gap-1.5">
                    {JOURNEY_STAGES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => handleSelectStage(s.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                          s.id === activeId ? 'bg-[#FF6B1A] text-[#1A1410]' : 'hover:bg-[#F4F4F4]'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
