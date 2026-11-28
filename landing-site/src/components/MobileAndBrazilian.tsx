import React, { useState, useRef } from 'react';
import { motion, useScroll, useTransform, useReducedMotion } from 'motion/react';
import { ArrowRight, Smartphone, Check, ShieldCheck, MessageSquare, CreditCard, Globe } from 'lucide-react';
import { useBrand, getContrastInk } from '../context/BrandContext';
import { EditorialReveal } from './ScrollMotion';

const MOBILE_TABS = [
  { id: 'inbox', label: 'Inbox' },
  { id: 'pipeline', label: 'Pipeline' },
  { id: 'agenda', label: 'Agenda' },
] as const;

const BRAZIL_PILLARS = [
  {
    title: 'Atendimento e suporte em português',
    desc: 'Documentação pública em doc.graao.com e suporte operacional conduzidos no idioma e fuso horário da sua equipe.',
    icon: Globe,
  },
  {
    title: 'Integrações com WhatsApp',
    desc: 'Conexões estruturadas respeitando os diferentes formatos suportados pela plataforma, suas regras de uso e políticas da Meta.',
    icon: MessageSquare,
  },
  {
    title: 'Pagamentos por Pix e cartão',
    desc: 'Cobrança em cadeia com suporte à AbacatePay para receber por Pix e cartão direto na conta da agência e do cliente.',
    icon: CreditCard,
  },
  {
    title: 'Independência comercial da agência',
    desc: 'Você define planos, margem, modelo de implantação e relacionamento direto com seus clientes no Brasil.',
    icon: ShieldCheck,
  },
];

export function MobileAndBrazilian() {
  const { config, openModal } = useBrand();
  const prefersReducedMotion = useReducedMotion();
  const mobileSectionRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: mobileSectionRef,
    offset: ['start end', 'end start'],
  });
  const phoneY = useTransform(scrollYProgress, [0, 1], [24, prefersReducedMotion ? 24 : -24]);

  const [mobileScreen, setMobileScreen] = useState<'inbox' | 'pipeline' | 'agenda'>('inbox');
  const displayAgency = config.agencyName.trim() || 'Sua Agência';
  const primaryInk = getContrastInk(config.primaryColor);

  return (
    <>
      <section ref={mobileSectionRef} className="bg-[#111111] text-[#F5F5F5] py-20 lg:py-28 border-b border-white/10 overflow-hidden">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <EditorialReveal className="lg:col-span-6">
              <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] text-white leading-[1.06] mb-5">
                Sua marca no bolso dos clientes.
              </h2>
              <p className="text-base sm:text-lg text-[#A6A6A6] leading-relaxed mb-8">
                Monte o aplicativo com o ícone, as cores e os módulos da sua agência e envie o link de instalação para a equipe dos clientes acompanharem conversas, contatos e agenda.
              </p>

              <div className="space-y-3 mb-8">
                {[
                  {
                    title: 'Acesso mobile via navegador e PWA',
                    detail: 'Interface responsiva instalável na tela inicial do celular com o ícone e domínio da sua agência.',
                  },
                  {
                    title: 'Experiência white label consistente',
                    detail: 'Sincronizada com a identidade visual e as cores configuradas pela agência para seus clientes.',
                  },
                  {
                    title: 'Operação em tempo real',
                    detail: 'Visualização de conversas, movimentação de oportunidades e consulta rápida à agenda.',
                  },
                ].map((item) => (
                  <div key={item.title} className="flex items-start gap-3 p-4 rounded-2xl bg-[#1C1C1C] border border-white/10">
                    <Check className="w-4 h-4 text-[#FF6B1A] mt-0.5 shrink-0" />
                    <div>
                      <div className="text-sm font-bold text-white">{item.title}</div>
                      <p className="text-xs text-[#A6A6A6] mt-0.5 leading-relaxed">{item.detail}</p>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => openModal('signup', 'Interesse na experiência mobile white label')}
                className="inline-flex items-center gap-2 px-6 min-h-[48px] rounded-full bg-[#FF6B1A] text-[#1A1410] text-sm font-bold hover:bg-[#FF7F38] transition-colors cursor-pointer"
              >
                <span>Conhecer a experiência mobile</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </EditorialReveal>

            <motion.div style={{ y: phoneY }} className="lg:col-span-6 flex justify-center">
              <div className="w-full max-w-[360px] rounded-[2rem] border border-white/20 bg-[#1C1C1C] p-3 shadow-2xl">
                <div className="rounded-[1.5rem] bg-[#FAFAFA] text-[#1A1A1A] overflow-hidden">
                  <div
                    className="px-4 py-4 flex items-center justify-between"
                    style={{ backgroundColor: config.primaryColor, color: primaryInk }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {config.logoDataUrl ? (
                        <img
                          src={config.logoDataUrl}
                          alt={`Logo ${displayAgency}`}
                          className="w-6 h-6 rounded object-contain bg-white p-0.5 shrink-0"
                        />
                      ) : (
                        <Smartphone className="w-4 h-4 shrink-0" />
                      )}
                      <span className="font-display text-sm font-bold truncate">{displayAgency}</span>
                    </div>
                    <span className="font-mono text-[10px] opacity-85">PWA Demo</span>
                  </div>

                  <div className="p-2 bg-[#E5E5E5] grid grid-cols-3 gap-1" role="tablist" aria-label="Telas do aplicativo">
                    {MOBILE_TABS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={mobileScreen === t.id}
                        onClick={() => setMobileScreen(t.id)}
                        className={`py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                          mobileScreen === t.id ? 'bg-white text-[#1A1A1A] shadow-sm' : 'text-[#5C5C5C]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <div className="p-4 min-h-[270px] space-y-3">
                    {mobileScreen === 'inbox' && (
                      <>
                        <div className="text-xs font-bold text-[#1A1A1A]">Conversas recentes</div>
                        {[
                          { name: 'Beatriz Alves', msg: 'Confirmado para quinta às 15h.', tag: 'WhatsApp' },
                          { name: 'Carlos Ferreira', msg: 'Recebeu a proposta por e-mail.', tag: 'E-mail' },
                          { name: 'Studio Alfa', msg: 'Agente de IA coletou dados.', tag: 'Webchat' },
                        ].map((c) => (
                          <div key={c.name} className="p-3 rounded-2xl bg-white border border-[#171717]/10 text-xs">
                            <div className="flex items-center justify-between font-bold text-[#1A1A1A]">
                              <span>{c.name}</span>
                              <span className="font-mono text-[10px] text-[#5C5C5C]">{c.tag}</span>
                            </div>
                            <div className="text-[#5C5C5C] mt-1">{c.msg}</div>
                          </div>
                        ))}
                      </>
                    )}

                    {mobileScreen === 'pipeline' && (
                      <>
                        <div className="text-xs font-bold text-[#1A1A1A]">Oportunidades ativas</div>
                        {[
                          { title: 'Implantação CRM + IA', stage: 'Proposta enviada', value: 'R$ 2.800' },
                          { title: 'Automação WhatsApp', stage: 'Em negociação', value: 'R$ 1.600' },
                        ].map((deal) => (
                          <div key={deal.title} className="p-3 rounded-2xl bg-white border border-[#171717]/10 text-xs">
                            <div className="font-bold text-[#1A1A1A]">{deal.title}</div>
                            <div className="flex items-center justify-between mt-1.5 text-[#5C5C5C]">
                              <span>{deal.stage}</span>
                              <span className="font-mono font-bold text-[#1A1A1A] tabular-nums">{deal.value}</span>
                            </div>
                          </div>
                        ))}
                      </>
                    )}

                    {mobileScreen === 'agenda' && (
                      <>
                        <div className="text-xs font-bold text-[#1A1A1A]">Compromissos de hoje</div>
                        {[
                          { hour: '10:00', title: 'Diagnóstico · Clínica Lúmen' },
                          { hour: '14:30', title: 'Onboarding · Nova subconta' },
                          { hour: '17:00', title: 'Revisão mensal · Habitat Sul' },
                        ].map((ev) => (
                          <div key={ev.hour} className="flex items-center gap-3 p-3 rounded-2xl bg-white border border-[#171717]/10 text-xs">
                            <span className="font-mono font-bold text-[#B8460B] tabular-nums">{ev.hour}</span>
                            <span className="text-[#1A1A1A] font-semibold">{ev.title}</span>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      <section className="bg-white py-20 lg:py-24 border-b border-[#171717]/9">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mb-12">
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-[-0.035em] text-[#1A1A1A] leading-[1.08] mb-4">
              Tecnologia brasileira para negócios brasileiros.
            </h2>
            <p className="text-base sm:text-lg text-[#5C5C5C] leading-relaxed">
              Uma plataforma desenvolvida para a realidade de quem empreende, atende e vende no Brasil, sem adaptações improvisadas de ferramentas estrangeiras.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {BRAZIL_PILLARS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="p-6 rounded-3xl bg-[#FAFAFA] border border-[#171717]/10 flex items-start gap-4">
                  <span className="w-10 h-10 rounded-xl bg-white border border-[#171717]/10 flex items-center justify-center text-[#B8460B] shrink-0">
                    <Icon className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#1A1A1A] mb-1.5">
                      {item.title}
                    </h3>
                    <p className="text-sm text-[#5C5C5C] leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
