import React, { useState } from 'react';
import { Send, ArrowRight, Bot, Database, Workflow, Cpu } from 'lucide-react';
import { AI_PLAYGROUND_SEGMENTS } from '../data/graaoContent';
import { useBrand } from '../context/BrandContext';
import { trackEvent } from '../utils/analytics';
import { EditorialReveal } from './ScrollMotion';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  actionLog?: string;
}

const AI_CAPABILITIES = [
  {
    title: 'Agent Studio',
    desc: 'Configure personalidade, regras de atendimento e objetivos comerciais sem código.',
    icon: Bot,
  },
  {
    title: 'Bases de conhecimento',
    desc: 'Alimente cada agente com documentos, serviços, horários e políticas da empresa.',
    icon: Database,
  },
  {
    title: 'Servidor MCP e ferramentas',
    desc: 'Conecte Claude, ChatGPT e outras IAs ao graao para consultar contatos, agendas e funis.',
    icon: Workflow,
  },
  {
    title: 'Agentes especializados',
    desc: 'Separe triagem, suporte, agendamento e qualificação comercial por subconta.',
    icon: Cpu,
  },
];

export function AIPlayground() {
  const { openModal } = useBrand();
  const [segmentId, setSegmentId] = useState(AI_PLAYGROUND_SEGMENTS[0].id);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: 'Olá. Esta é uma demonstração interativa configurada com uma base de conhecimento ilustrativa. Escolha uma pergunta sugerida ou digite sua dúvida abaixo.',
    },
  ]);
  const [customInput, setCustomInput] = useState('');
  const [started, setStarted] = useState(false);

  const segment =
    AI_PLAYGROUND_SEGMENTS.find((s) => s.id === segmentId) || AI_PLAYGROUND_SEGMENTS[0];

  const handleSegmentChange = (newId: (typeof AI_PLAYGROUND_SEGMENTS)[number]['id']) => {
    setSegmentId(newId);
    const nextSeg = AI_PLAYGROUND_SEGMENTS.find((s) => s.id === newId) || AI_PLAYGROUND_SEGMENTS[0];
    setMessages([
      {
        role: 'assistant',
        text: `Contexto alterado para ${nextSeg.sampleCompany}. Selecione uma pergunta para testar como o agente responde com base nos dados desse negócio.`,
      },
    ]);
    if (!started) {
      setStarted(true);
      trackEvent('ai_demo_started', { segment: newId });
    }
  };

  const sendPrompt = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > 180) return;

    if (!started) {
      setStarted(true);
      trackEvent('ai_demo_started', { segment: segment.id });
    }
    trackEvent('ai_demo_message_sent', { segment: segment.id });

    const exactMatch = segment.responses[trimmed];
    let replyText = exactMatch?.reply;
    let actionLog = exactMatch?.actionLog;

    if (!replyText) {
      const lower = trimmed.toLowerCase();
      if (lower.includes('horário') || lower.includes('horario') || lower.includes('agenda') || lower.includes('visita')) {
        const ref = segment.responses['Quais horários estão disponíveis?'];
        replyText = ref.reply;
        actionLog = ref.actionLog;
      } else if (lower.includes('preço') || lower.includes('valor') || lower.includes('quanto')) {
        replyText = `As condições variam conforme o escopo escolhido em ${segment.sampleCompany}. Posso coletar seus dados e transferir para um consultor apresentar a opção adequada ao seu caso.`;
        actionLog = 'Regra de governança: solicitação comercial direcionada ao funil de atendimento';
      } else {
        const fallback = segment.responses['Como funciona o serviço?'];
        replyText = fallback.reply;
        actionLog = `Resposta simulada a partir da base de conhecimento de ${segment.label}`;
      }
    }

    setMessages((prev) => [
      ...prev,
      { role: 'user', text: trimmed },
      { role: 'assistant', text: replyText, actionLog },
    ]);
    setCustomInput('');
  };

  return (
    <section id="ia-aplicada" className="bg-[#111111] text-[#F5F5F5] py-20 lg:py-28 border-b border-white/10">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <EditorialReveal className="lg:col-span-5">
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-[-0.035em] text-white leading-[1.08] mb-5">
              Seus clientes não precisam apenas de um chatbot. Precisam de inteligência.
            </h2>
            <p className="text-base text-[#A6A6A6] leading-relaxed mb-8">
              Crie agentes de inteligência artificial preparados para trabalhar com o contexto e as informações de cada empresa, conectados diretamente ao CRM, à agenda e às automações.
            </p>

            <div className="space-y-4 mb-8">
              {AI_CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <div key={cap.title} className="flex items-start gap-3.5">
                    <span className="w-9 h-9 rounded-xl bg-[#1C1C1C] border border-white/10 flex items-center justify-center shrink-0 text-[#FF6B1A]">
                      <Icon className="w-4 h-4" />
                    </span>
                    <div>
                      <h3 className="font-display text-sm font-bold text-white">{cap.title}</h3>
                      <p className="text-xs sm:text-sm text-[#A6A6A6] mt-0.5 leading-relaxed">{cap.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => openModal('signup', 'Interesse no Agent Studio e IA aplicada')}
              className="inline-flex items-center gap-2 px-6 min-h-[48px] rounded-full bg-[#FF6B1A] text-[#1A1410] text-sm font-bold hover:bg-[#FF7F38] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Conhecer a inteligência da graao</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </EditorialReveal>

          <div className="lg:col-span-7">
            <div className="graao-glass-dark rounded-3xl border border-white/12 overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-white/10 bg-[#262626]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <span className="font-mono text-xs text-[#1FE5F0]">AI Playground</span>
                  <span className="text-[11px] font-mono text-[#A6A6A6]">
                    Simulação demonstrativa com respostas predefinidas
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Segmentos do AI Playground">
                  {AI_PLAYGROUND_SEGMENTS.map((seg) => (
                    <button
                      key={seg.id}
                      type="button"
                      role="tab"
                      aria-selected={segmentId === seg.id}
                      onClick={() => handleSegmentChange(seg.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        segmentId === seg.id
                          ? 'bg-[#FF6B1A] text-[#1A1410]'
                          : 'bg-[#111111] text-[#A6A6A6] border border-white/10 hover:text-white'
                      }`}
                    >
                      {seg.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="px-5 py-3 border-b border-white/8 bg-[#161616] text-xs">
                <div className="font-bold text-white">{segment.agentName}</div>
                <div className="text-[#A6A6A6] mt-0.5">{segment.sampleCompany} · {segment.knowledgeSource}</div>
              </div>

              <div data-lenis-prevent className="p-5 h-[290px] overflow-y-auto space-y-3 preview-scroll" aria-live="polite">
                {messages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-[#FF6B1A] text-[#1A1410] font-semibold'
                          : 'bg-[#262626] text-[#F5F5F5] border border-white/10'
                      }`}
                    >
                      {msg.text}
                    </div>
                    {msg.actionLog && (
                      <div className="mt-1.5 text-[11px] font-mono text-[#1FE5F0] max-w-[85%]">
                        Ação na plataforma: {msg.actionLog}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="p-4 sm:p-5 border-t border-white/10 bg-[#161616] space-y-3">
                <div className="flex flex-wrap gap-2">
                  {segment.suggestedQuestions.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendPrompt(q)}
                      className="px-3 py-1.5 rounded-full border border-white/12 bg-[#262626] hover:border-[#FF6B1A]/60 text-xs text-[#E5E5E5] transition-colors text-left cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendPrompt(customInput);
                  }}
                  className="flex items-center gap-2"
                >
                  <label htmlFor="ai-playground-input" className="sr-only">
                    Digite uma pergunta demonstrativa
                  </label>
                  <input
                    id="ai-playground-input"
                    type="text"
                    maxLength={180}
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    placeholder="Ou digite uma pergunta sobre horários, serviços..."
                    className="flex-1 px-4 py-2.5 rounded-full bg-[#262626] border border-white/12 text-xs sm:text-sm text-white placeholder-[#A6A6A6] focus:outline-none focus:border-[#FF6B1A]"
                  />
                  <button
                    type="submit"
                    aria-label="Enviar pergunta demonstrativa"
                    className="px-5 py-2.5 rounded-full bg-[#FF6B1A] text-[#1A1410] hover:bg-[#FF7F38] transition-colors inline-flex items-center gap-1.5 text-xs font-bold shrink-0 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Testar</span>
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
