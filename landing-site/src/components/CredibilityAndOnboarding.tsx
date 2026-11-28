import React, { useState } from 'react';
import { ArrowRight, Shield, Lock, BookOpen, Check } from 'lucide-react';
import { useBrand } from '../context/BrandContext';

const TRANSPARENCY_PILLARS = [
  {
    id: 'isolamento',
    label: 'Isolamento multi-empresa',
    title: 'Subcontas isoladas por padrão',
    summary:
      'Cada cliente atendido pela sua agência opera em uma subconta independente. Contatos, históricos de conversa, pipelines e bases de conhecimento permanecem segregados.',
    points: [
      'Permissões granulares por usuário e equipe',
      'Um cliente nunca acessa dados de outro cliente',
      'Gestão centralizada no painel da agência',
    ],
    icon: Shield,
  },
  {
    id: 'seguranca',
    label: 'Segurança e LGPD',
    title: 'Boas práticas de privacidade e acesso',
    summary:
      'Controle de sessões, proteção contra acessos indevidos e transparência no tratamento de dados pessoais em conformidade com a legislação brasileira.',
    points: [
      'Criptografia em trânsito (HTTPS/TLS)',
      'Logs de ações operacionais na plataforma',
      'Fluxo claro para exportação e exclusão de dados',
    ],
    icon: Lock,
  },
  {
    id: 'documentacao',
    label: 'Documentação e APIs',
    title: 'Central de ajuda pública em doc.graao.com',
    summary:
      'Guias objetivos em português para configurar white label, criar subcontas, conectar WhatsApp, AbacatePay e integrar Claude ou ChatGPT via Servidor MCP.',
    points: [
      'Documentação pública em português',
      'Servidor MCP para conectar IAs ao graao',
      'Suporte direto com time brasileiro',
    ],
    icon: BookOpen,
  },
];

const ONBOARDING_STEPS = [
  {
    step: '01',
    title: 'Entre com o Google',
    description: 'Acesse o graao e conheça o ambiente da sua agência.',
    detail: 'Use a conta Google da agência para abrir o painel administrativo, explorar módulos e alinhar seu modelo comercial.',
    previewLabel: 'Painel inicial da agência',
  },
  {
    step: '02',
    title: 'Personalize sua operação',
    description: 'Configure sua identidade e organize as ferramentas que deseja utilizar.',
    detail: 'Defina logotipo, cores, domínio personalizado (conforme plano) e estruture os setups prontos de funis, automações e agentes de IA.',
    previewLabel: 'Configuração de marca e domínio',
  },
  {
    step: '03',
    title: 'Ative seus clientes',
    description: 'Ligue WhatsApp, pagamentos e comece a entregar com sua marca.',
    detail: 'Crie subcontas separadas a partir de um setup pronto, conecte o WhatsApp do cliente e a cobrança por Pix e cartão.',
    previewLabel: 'Provisionamento de subcontas',
  },
];

export function CredibilityAndOnboarding() {
  const { openModal } = useBrand();
  const [activePillarId, setActivePillarId] = useState(TRANSPARENCY_PILLARS[0].id);
  const [activeStepIdx, setActiveStepIdx] = useState(0);

  const activePillar =
    TRANSPARENCY_PILLARS.find((p) => p.id === activePillarId) || TRANSPARENCY_PILLARS[0];
  const activeStep = ONBOARDING_STEPS[activeStepIdx];

  return (
    <>
      <section className="bg-[#FAFAFA] py-20 lg:py-28 border-b border-[#171717]/9">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5">
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-[-0.035em] text-[#1A1A1A] leading-[1.08] mb-4">
                Não precisa imaginar. Veja funcionando.
              </h2>
              <p className="text-base text-[#5C5C5C] leading-relaxed mb-8">
                Em vez de promessas infladas ou números genéricos, mostramos a arquitetura real que sustenta a operação da sua agência e dos seus clientes.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => openModal('contact', 'Solicitação de demonstração guiada da plataforma')}
                  className="inline-flex items-center gap-2 px-6 min-h-[48px] rounded-full bg-[#FF6B1A] text-[#1A1410] text-sm font-bold hover:bg-[#FF7F38] transition-colors cursor-pointer"
                >
                  <span>Conhecer a plataforma por dentro</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="https://doc.graao.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-[#B8460B] hover:underline underline-offset-4 px-2 py-2"
                >
                  <span>Central de ajuda</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="flex flex-wrap gap-2 mb-5" role="tablist" aria-label="Pilares de transparência técnica">
                {TRANSPARENCY_PILLARS.map((pillar) => {
                  const active = pillar.id === activePillarId;
                  return (
                    <button
                      key={pillar.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActivePillarId(pillar.id)}
                      className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#111111] text-white border-[#111111]'
                          : 'bg-white text-[#5C5C5C] border-[#171717]/12 hover:text-[#1A1A1A]'
                      }`}
                    >
                      {pillar.label}
                    </button>
                  );
                })}
              </div>

              <div className="rounded-3xl bg-white border border-[#171717]/10 p-6 sm:p-8">
                <div className="flex items-start gap-4 mb-5">
                  <span className="w-10 h-10 rounded-xl bg-[#FAFAFA] border border-[#171717]/10 flex items-center justify-center text-[#B8460B] shrink-0">
                    <activePillar.icon className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="font-display text-xl font-bold text-[#1A1A1A]">
                      {activePillar.title}
                    </h3>
                    <p className="text-sm text-[#5C5C5C] mt-1 leading-relaxed">
                      {activePillar.summary}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-5 border-t border-[#171717]/8">
                  {activePillar.points.map((pt) => (
                    <div key={pt} className="p-3 rounded-xl bg-[#FAFAFA] text-xs text-[#1A1A1A] flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-[#FF6B1A] mt-0.5 shrink-0" />
                      <span>{pt}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white py-20 lg:py-28 border-b border-[#171717]/9">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mb-12">
            <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] text-[#1A1A1A] leading-[1.06]">
              Sua próxima fase começa em três passos.
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-5 space-y-3">
              {ONBOARDING_STEPS.map((item, idx) => {
                const selected = idx === activeStepIdx;
                return (
                  <button
                    key={item.step}
                    type="button"
                    onClick={() => setActiveStepIdx(idx)}
                    className={`w-full text-left p-5 rounded-2xl border transition-all cursor-pointer ${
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
                      {item.step}.
                    </div>
                    <h3 className="font-display text-lg font-bold">{item.title}</h3>
                    <p
                      className={`text-sm mt-1 ${
                        selected ? 'text-[#D9D9D9]' : 'text-[#5C5C5C]'
                      }`}
                    >
                      {item.description}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-7 flex flex-col">
              <div className="flex-1 rounded-3xl bg-[#FAFAFA] border border-[#171717]/10 p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#171717]/10 mb-6">
                    <span className="font-mono text-xs font-semibold text-[#B8460B]">
                      Passo {activeStep.step} · {activeStep.previewLabel}
                    </span>
                    <span className="font-mono text-xs text-[#5C5C5C]">Fluxo de implantação</span>
                  </div>

                  <h3 className="font-display text-2xl font-bold text-[#1A1A1A] mb-3">
                    {activeStep.title}
                  </h3>
                  <p className="text-base text-[#5C5C5C] leading-relaxed mb-6">
                    {activeStep.detail}
                  </p>

                  {activeStepIdx === 0 && (
                    <div className="p-4 rounded-2xl bg-white border border-[#171717]/10 text-xs text-[#5C5C5C]">
                      Acesso com conta Google da agência → Seleção de escopo → Abertura imediata do painel principal.
                    </div>
                  )}
                  {activeStepIdx === 1 && (
                    <div className="p-4 rounded-2xl bg-white border border-[#171717]/10 text-xs text-[#5C5C5C]">
                      Upload de logo e paleta → Apontamento de domínio próprio (DNS) → Definição de setups prontos para subcontas.
                    </div>
                  )}
                  {activeStepIdx === 2 && (
                    <div className="p-4 rounded-2xl bg-white border border-[#171717]/10 text-xs text-[#5C5C5C]">
                      Abertura da subconta do cliente → Conexão de WhatsApp e AbacatePay → Entrega com a marca da sua agência.
                    </div>
                  )}
                </div>

                <div className="mt-8 pt-6 border-t border-[#171717]/10 flex flex-wrap items-center justify-between gap-4">
                  <span className="text-xs text-[#5C5C5C]">
                    Recursos avançados como domínio e WhatsApp seguem etapas técnicas de validação.
                  </span>
                  <button
                    type="button"
                    onClick={() => openModal('signup')}
                    className="inline-flex items-center gap-2 px-6 min-h-[46px] rounded-full bg-[#FF6B1A] text-[#1A1410] text-xs sm:text-sm font-bold hover:bg-[#FF7F38] transition-colors cursor-pointer"
                  >
                    <span>Criar minha plataforma</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
