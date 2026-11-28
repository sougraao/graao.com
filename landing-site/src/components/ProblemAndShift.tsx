import React, { useState, useRef } from 'react';
import { motion, AnimatePresence, useScroll, useMotionValueEvent, useReducedMotion } from 'motion/react';
import { ArrowRight, Check, Layers, Unlink } from 'lucide-react';
import { useBrand } from '../context/BrandContext';
import { EditorialReveal } from './ScrollMotion';
import { trackEvent } from '../utils/analytics';

const FRAGMENTED_ITEMS = [
  { name: 'CRM isolado', issue: 'Login e cobrança separados' },
  { name: 'Disparador de WhatsApp', issue: 'Sem histórico no funil' },
  { name: 'Construtor de páginas', issue: 'Webhooks quebram em silêncio' },
  { name: 'Ferramenta de automação', issue: 'Custo extra por tarefa' },
  { name: 'Chatbot genérico', issue: 'Não lê dados reais do negócio' },
  { name: 'Planilhas de controle', issue: 'Retrabalho manual diário' },
];

const SHIFT_BENEFITS = [
  'Crie novas possibilidades de receita recorrente.',
  'Amplie seu catálogo de serviços.',
  'Aumente o valor percebido da sua agência.',
  'Padronize a implantação de novos clientes.',
  'Conecte marketing, atendimento e vendas.',
  'Reduza a dependência de ferramentas desconectadas.',
];

export function ProblemAndShift() {
  const { openModal } = useBrand();
  const prefersReducedMotion = useReducedMotion();
  const ruptureRef = useRef<HTMLElement>(null);
  const [viewMode, setViewMode] = useState<'fragmented' | 'unified'>('fragmented');
  const [manualOverride, setManualOverride] = useState(false);

  const { scrollYProgress } = useScroll({
    target: ruptureRef,
    offset: ['start center', 'end center'],
  });

  // Scroll-driven narrative transition: as the reader advances through Act 02,
  // the fragmented tools automatically organize into the unified graao architecture.
  useMotionValueEvent(scrollYProgress, 'change', (latest) => {
    if (manualOverride || prefersReducedMotion) return;
    if (latest > 0.45 && viewMode !== 'unified') {
      setViewMode('unified');
    } else if (latest <= 0.35 && viewMode !== 'fragmented') {
      setViewMode('fragmented');
    }
  });

  const handleManualToggle = (mode: 'fragmented' | 'unified') => {
    setManualOverride(true);
    setViewMode(mode);
  };

  return (
    <>
      {/* ATO 02 — IDENTIFICAÇÃO */}
      <section id="ruptura" ref={ruptureRef} className="bg-white py-20 lg:py-28 border-b border-[#171717]/9">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <EditorialReveal className="lg:col-span-5">
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-[-0.035em] text-[#1A1A1A] leading-[1.08] mb-6">
                Sua agência não precisa de mais ferramentas. Precisa de menos problemas.
              </h2>
              <div className="space-y-4 text-base text-[#5C5C5C] leading-relaxed">
                <p>
                  Você vende marketing, gerencia campanhas, acompanha resultados, atende clientes e ainda precisa encontrar tempo para fazer sua própria empresa crescer.
                </p>
                <p>
                  Enquanto isso, sua operação depende de ferramentas desconectadas, assinaturas espalhadas e processos que precisam ser repetidos a cada novo cliente.
                </p>
              </div>

              <div className="mt-8 pt-6 border-t border-[#171717]/10 grid grid-cols-3 gap-4">
                <div className="font-display text-base font-bold text-[#1A1A1A]">Mais assinaturas.</div>
                <div className="font-display text-base font-bold text-[#1A1A1A]">Mais integrações.</div>
                <div className="font-display text-base font-bold text-[#1A1A1A]">Mais complexidade.</div>
              </div>

              <p className="mt-6 text-base font-medium text-[#1A1A1A]">
                E, no final, é sua agência que precisa fazer tudo funcionar.{' '}
                <span className="text-[#B8460B] font-bold">O graao existe para mudar isso.</span>
              </p>
            </EditorialReveal>

            <div className="lg:col-span-7">
              <div className="rounded-3xl border border-[#171717]/10 bg-[#FAFAFA] p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                  <div>
                    <div className="font-mono text-xs text-[#5C5C5C]">
                      Arquitetura operacional · {manualOverride ? 'Seleção manual' : 'Guiada pelo scroll'}
                    </div>
                    <h3 className="font-display text-lg font-bold text-[#1A1A1A]">
                      {viewMode === 'fragmented'
                        ? 'Operação fragmentada em ferramentas isoladas'
                        : 'Infraestrutura unificada sob a marca da agência'}
                    </h3>
                  </div>

                  <div className="inline-flex p-1 rounded-full bg-[#E5E5E5]" role="tablist" aria-label="Comparar arquitetura">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={viewMode === 'fragmented'}
                      onClick={() => handleManualToggle('fragmented')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        viewMode === 'fragmented'
                          ? 'bg-white text-[#1A1A1A] shadow-sm'
                          : 'text-[#5C5C5C] hover:text-[#1A1A1A]'
                      }`}
                    >
                      <Unlink className="w-3.5 h-3.5" />
                      <span>Caos atual</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={viewMode === 'unified'}
                      onClick={() => handleManualToggle('unified')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        viewMode === 'unified'
                          ? 'bg-[#FF6B1A] text-[#1A1410] shadow-sm'
                          : 'text-[#5C5C5C] hover:text-[#1A1A1A]'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Estrutura graao</span>
                    </button>
                  </div>
                </div>

                <AnimatePresence mode="wait">
                  {viewMode === 'fragmented' ? (
                    <motion.div
                      key="fragmented"
                      initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReducedMotion ? undefined : { opacity: 0, y: -10 }}
                      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                    >
                      {FRAGMENTED_ITEMS.map((item, idx) => (
                        <div
                          key={item.name}
                          className="p-4 rounded-2xl bg-white border border-dashed border-[#171717]/20 flex flex-col justify-between"
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-sm font-bold text-[#1A1A1A]">{item.name}</span>
                            <span className="font-mono text-[11px] text-[#5C5C5C]">Fornecedor 0{idx + 1}</span>
                          </div>
                          <p className="text-xs text-[#5C5C5C]">{item.issue}</p>
                        </div>
                      ))}
                    </motion.div>
                  ) : (
                    <motion.div
                      key="unified"
                      initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98, y: 10 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                      className="graao-glass-dark rounded-2xl text-[#F5F5F5] p-5 sm:p-6 border border-white/12"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-4 border-b border-white/10">
                        <div>
                          <span className="font-mono text-[11px] text-[#1FE5F0]">
                            Núcleo integrado · Subcontas por cliente
                          </span>
                          <div className="font-display text-base font-bold text-white mt-0.5">
                            Tudo organizado em uma arquitetura única
                          </div>
                        </div>
                        <span className="font-mono text-xs text-[#A6A6A6]">1 painel · sua marca</span>
                      </div>

                      <div className="space-y-2.5">
                        {[
                          {
                            layer: 'Atendimento & WhatsApp',
                            detail: 'Conversas centralizadas · triagem IA + time humano',
                            accent: '#FFFFFF',
                            count: 'Canal',
                          },
                          {
                            layer: 'CRM & Oportunidades',
                            detail: 'Funis visuais por subconta · histórico sem perda de contexto',
                            accent: '#FF8A4C',
                            count: 'Vendas',
                          },
                          {
                            layer: 'Agenda & Lembretes',
                            detail: 'Reservas integradas · confirmações e reagendamentos automáticos',
                            accent: '#1FE5F0',
                            count: 'Agenda',
                          },
                          {
                            layer: 'Automações, Pix & MCP',
                            detail: 'AbacatePay · fluxos contínuos · Servidor MCP para IAs',
                            accent: '#A6A6A6',
                            count: 'Núcleo',
                          },
                        ].map((row, idx) => (
                          <motion.div
                            key={row.layer}
                            initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.3, delay: idx * 0.05 }}
                            className="rounded-xl bg-white/[0.04] border border-white/10 px-4 py-3 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div
                                className="font-display text-xs sm:text-sm font-bold truncate"
                                style={{ color: row.accent }}
                              >
                                {row.layer}
                              </div>
                              <div className="text-[11px] sm:text-xs text-[#A6A6A6] truncate mt-0.5">
                                {row.detail}
                              </div>
                            </div>
                            <span className="font-mono text-[11px] text-[#D9D9D9] shrink-0 flex items-center gap-1.5">
                              <span>{row.count}</span>
                              <Check className="w-3.5 h-3.5 text-[#FF6B1A]" />
                            </span>
                          </motion.div>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ATO 03 — TRANSFORMAÇÃO DO MODELO DE NEGÓCIO */}
      <section id="novo-modelo" className="bg-[#111111] text-[#F5F5F5] py-20 lg:py-28">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
          <EditorialReveal className="max-w-3xl mb-14">
            <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] text-white leading-[1.06] mb-5">
              Sua agência já vende marketing. Agora pode vender tecnologia.
            </h2>
            <p className="text-base sm:text-lg text-[#A6A6A6] leading-relaxed">
              Ofereça aos seus clientes uma plataforma completa de marketing, atendimento e vendas, utilizando a identidade visual da sua agência. Defina sua estratégia comercial, configure suas soluções e estabeleça quanto cobrar de cada cliente, sem precisar desenvolver um software do zero.
            </p>
          </EditorialReveal>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-14">
            <EditorialReveal delay={0.05} className="graao-glass-dark rounded-3xl border border-white/10 p-6 sm:p-8">
              <div className="font-mono text-xs text-[#A6A6A6] mb-2">Modelo tradicional</div>
              <h3 className="font-display text-xl font-bold text-white mb-6">
                Dependente de entrega manual e terceiros
              </h3>

              <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-sm font-semibold text-[#A6A6A6] mb-6">
                <span className="px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-white">Serviços</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
                <span className="px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-white">Trabalho operacional</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
                <span className="px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-white">Receita</span>
              </div>

              <p className="text-sm text-[#A6A6A6] leading-relaxed">
                Cada cliente novo exige configurar ferramentas externas diferentes. Quando o cliente encerra o contrato de serviço, leva embora toda a rotina sem vínculo tecnológico com a agência.
              </p>
            </EditorialReveal>

            <EditorialReveal delay={0.12} className="graao-glass-dark rounded-3xl border border-[#FF6B1A]/50 p-6 sm:p-8">
              <div className="font-mono text-xs text-[#FF8A4C] mb-2">Modelo potencializado</div>
              <h3 className="font-display text-xl font-bold text-white mb-6">
                Infraestrutura própria como alavanca comercial
              </h3>

              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold mb-6">
                <span className="px-3 py-2 rounded-xl bg-[#111111] border border-white/15 text-white">Serviços</span>
                <span className="text-[#FF6B1A] font-mono">+</span>
                <span className="px-3 py-2 rounded-xl bg-[#111111] border border-white/15 text-white">Tecnologia</span>
                <span className="text-[#FF6B1A] font-mono">+</span>
                <span className="px-3 py-2 rounded-xl bg-[#111111] border border-white/15 text-white">Automações & IA</span>
                <ArrowRight className="w-4 h-4 text-[#FF6B1A] shrink-0" />
                <span className="px-3.5 py-2 rounded-full bg-[#FF6B1A] text-[#1A1410] font-bold">
                  Novas possibilidades comerciais
                </span>
              </div>

              <p className="text-sm text-[#D9D9D9] leading-relaxed">
                A agência passa a ofertar plataforma proprietária junto ao escopo de marketing, estruturando pacotes de software, implantação e acompanhamento conforme sua estratégia.
              </p>
            </EditorialReveal>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-5 pt-8 border-t border-white/10">
            {SHIFT_BENEFITS.map((benefit, index) => (
              <EditorialReveal key={benefit} delay={index * 0.04} className="flex items-start gap-3">
                <span className="font-mono text-xs text-[#FF8A4C] mt-1 shrink-0">0{index + 1}.</span>
                <p className="text-sm sm:text-base text-[#E5E5E5] leading-snug">{benefit}</p>
              </EditorialReveal>
            ))}
          </div>

          <div className="mt-10 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => {
                trackEvent('hero_cta_click', { origin: 'business_model_shift' });
                openModal('signup');
              }}
              className="inline-flex items-center gap-2.5 px-6 min-h-[50px] rounded-full bg-[#FF6B1A] text-[#1A1410] text-sm sm:text-base font-bold hover:bg-[#FF7F38] transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-[0_8px_22px_-10px_rgba(255,107,26,0.75)]"
            >
              <span>Quero vender tecnologia</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <span className="text-xs font-mono text-[#A6A6A6]">
              Desenvolver um software é nosso trabalho. Construir um negócio é o seu.
            </span>
          </div>

          {/* 8-column Native Stack Strip inspired by LogoCloud Section 6 */}
          <div className="mt-16 pt-10 border-t border-white/10">
            <p className="text-center font-mono text-xs text-[#A6A6A6] mb-8">
              Infraestrutura conectada para operar com estabilidade no mercado brasileiro
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-6 text-center items-center">
              {[
                'WhatsApp Oficial',
                'AbacatePay Pix',
                'Google Calendar',
                'Servidor MCP',
                'Claude & ChatGPT',
                'Meta Ads',
                'Webhooks & API',
                'Domínio Próprio',
              ].map((tech, idx) => (
                <EditorialReveal
                  key={tech}
                  delay={idx * 0.04}
                  yOffset={10}
                  className="font-display text-xs sm:text-sm font-semibold tracking-tight text-white/55 hover:text-white transition-colors"
                >
                  {tech}
                </EditorialReveal>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
