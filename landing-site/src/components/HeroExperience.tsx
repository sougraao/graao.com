import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence, useReducedMotion, useScroll, useTransform } from 'motion/react';
import {
  ArrowRight,
  MessageSquare,
  Kanban,
  Calendar,
  Bot,
  Workflow,
  UserCheck,
  Search,
  Reply,
  Forward,
  Archive,
  CheckCircle2,
  Sparkles,
  Paperclip,
} from 'lucide-react';
import { useBrand, getContrastInk } from '../context/BrandContext';
import { GraaoMark } from './GraaoSignature';
import { trackEvent } from '../utils/analytics';

type WorkspaceSectionId = 'inbox' | 'crm' | 'agenda' | 'ai' | 'workflows' | 'portal';

interface WorkspaceThread {
  id: string;
  section: WorkspaceSectionId;
  subaccount: string;
  contact: string;
  channel: string;
  subject: string;
  preview: string;
  time: string;
  unread: boolean;
  aiSummary: string;
  body: string[];
  attachment?: string;
  crmValue: string;
  crmStage: string;
}

const DEMO_IDENTITIES = [
  { name: 'Vértice Digital', domain: 'app.verticedigital.com.br', accent: '#FF6B1A', secondary: '#1FE5F0' },
  { name: 'Norte Studio', domain: 'plataforma.nortestudio.com.br', accent: '#1FE5F0', secondary: '#FF6B1A' },
  { name: 'Base Estratégica', domain: 'crm.baseestrategica.com.br', accent: '#FF8A4C', secondary: '#C2410C' },
];

const WORKSPACE_NAV: {
  id: WorkspaceSectionId;
  label: string;
  count?: number;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'inbox', label: 'Conversas', count: 12, icon: MessageSquare },
  { id: 'crm', label: 'Funil CRM', count: 8, icon: Kanban },
  { id: 'agenda', label: 'Agenda', count: 4, icon: Calendar },
  { id: 'ai', label: 'Agentes IA', icon: Bot },
  { id: 'workflows', label: 'Automações', icon: Workflow },
  { id: 'portal', label: 'Portal do Cliente', icon: UserCheck },
];

const SUBACCOUNT_FILTERS = [
  { name: 'Clínica Lúmen', dotColor: '#FF6B1A' },
  { name: 'Habitat Sul', dotColor: '#1FE5F0' },
  { name: 'Instituto Forma', dotColor: '#FF8A4C' },
  { name: 'Loja Brisa', dotColor: '#10B981' },
];

const WORKSPACE_THREADS: WorkspaceThread[] = [
  {
    id: 'th-1',
    section: 'inbox',
    subaccount: 'Clínica Lúmen',
    contact: 'Marina Costa',
    channel: 'WhatsApp Oficial',
    subject: 'Avaliação odontológica · Quinta-feira',
    preview: 'Vi o anúncio de vocês no Instagram e gostaria de saber os horários disponíveis...',
    time: '09:41',
    unread: true,
    aiSummary:
      'Lead qualificado pelo Agente IA com base na agenda da Clínica Lúmen. Interesse em avaliação esta semana; 2 horários sugeridos e etapa atualizada para Agendado.',
    body: [
      'Oi! Vi a campanha de vocês no Instagram e quero agendar uma avaliação para esta quinta-feira no período da tarde.',
      'Agente IA (Clínica Lúmen): Olá, Marina! Temos horários abertos na quinta às 14h30 e às 16h00 com a Dra. Camila. Qual fica melhor para você?',
      'Marina: Pode reservar às 14h30! Vocês aceitam Pix no dia ou confirmação antecipada?',
    ],
    attachment: 'agendamento-lumen-14h30.ics',
    crmValue: 'R$ 2.400',
    crmStage: 'Agendado via IA',
  },
  {
    id: 'th-2',
    section: 'crm',
    subaccount: 'Habitat Sul',
    contact: 'Rafael Nogueira',
    channel: 'Funil Comercial',
    subject: 'Proposta de gestão + plataforma white label',
    preview: 'Recebi o acesso ao portal com a marca da agência e aprovei o escopo mensal...',
    time: '08:52',
    unread: true,
    aiSummary:
      'Proposta visualizada no Portal do Cliente. Cliente solicitou criação da subconta dedicada com 3 atendentes no WhatsApp e cobrança recorrente via AbacatePay.',
    body: [
      'Rafael acessou a proposta interativa pelo domínio personalizado da sua agência e sinalizou aprovação.',
      'Workflow automático preparou a subconta Habitat Sul com pipeline de atendimento, formulário de captação e lembretes de visita.',
      'Próxima ação sugerida: confirmar ativação da assinatura e liberar o treinamento inicial no portal.',
    ],
    attachment: 'proposta-habitat-sul.pdf',
    crmValue: 'R$ 3.100/mês',
    crmStage: 'Implantação',
  },
  {
    id: 'th-3',
    section: 'ai',
    subaccount: 'Instituto Forma',
    contact: 'Agente IA · Secretaria',
    channel: 'Agent Studio + MCP',
    subject: 'Triagem automática de matrículas concluída',
    preview: '14 interessados receberam valores, grade horária e link de inscrição via Pix...',
    time: 'Ontem',
    unread: false,
    aiSummary:
      'Agente treinado com a base de conhecimento do Instituto Forma respondeu 100% das dúvidas sobre horários e parcelamento, encaminhando 4 casos específicos para atendente humano.',
    body: [
      'Base de conhecimento consultada: Catálogo de Cursos 2026 + Tabela de Horários.',
      'Servidor MCP sincronizou novos contatos diretamente no funil de matrículas e registrou as conversas na linha do tempo de cada aluno.',
      'Follow-up automático agendado em 24h para leads que abriram o link do AbacatePay e ainda não concluíram.',
    ],
    attachment: 'relatorio-triagem-ia.json',
    crmValue: '14 leads ativos',
    crmStage: 'Qualificação IA',
  },
  {
    id: 'th-4',
    section: 'workflows',
    subaccount: 'Loja Brisa',
    contact: 'AbacatePay · Cobrança',
    channel: 'Pagamentos & Fluxos',
    subject: 'Assinatura mensal compensada via Pix',
    preview: 'Pagamento confirmado automaticamente · Acesso da subconta renovado sem ação manual...',
    time: 'Ontem',
    unread: false,
    aiSummary:
      'Cobrança recorrente via Pix compensada em segundos. Workflow disparou confirmação no WhatsApp do cliente e atualizou a situação financeira da subconta.',
    body: [
      'Evento recebido: billing.paid (AbacatePay Pix).',
      'Subconta Loja Brisa mantida ativa automaticamente e comprovante registrado no Portal do Cliente.',
      'Resumo financeiro atualizado no painel administrativo da agência.',
    ],
    crmValue: 'Pix confirmado',
    crmStage: 'Ativo',
  },
  {
    id: 'th-5',
    section: 'agenda',
    subaccount: 'Clínica Lúmen',
    contact: 'Bruno Almeida',
    channel: 'Agenda & Lembretes',
    subject: 'Reagendamento confirmado pelo próprio lead',
    preview: 'Alterou horário de terça para sexta-feira às 10h00 sem acionar a recepção...',
    time: 'Seg',
    unread: false,
    aiSummary:
      'Link de autoatendimento da agenda liberou o horário anterior automaticamente para outro paciente e enviou novo lembrete programado no WhatsApp.',
    body: [
      'Bruno solicitou troca de horário pelo link enviado 24h antes da consulta.',
      'Regra de disponibilidade verificada no Google Calendar integrado sem conflitos.',
      'Horário antigo liberado na grade da Clínica Lúmen.',
    ],
    crmValue: 'Consulta confirmada',
    crmStage: 'Agenda sincronizada',
  },
  {
    id: 'th-6',
    section: 'portal',
    subaccount: 'Habitat Sul',
    contact: 'Equipe Comercial',
    channel: 'Portal do Cliente',
    subject: 'Relatório semanal disponível no app da agência',
    preview: 'Cliente acompanhou novas oportunidades e conversas direto pelo próprio domínio...',
    time: 'Seg',
    unread: false,
    aiSummary:
      'Subconta isolada operando 100% sob a identidade visual da agência: sem exposição de fornecedores externos e com histórico centralizado.',
    body: [
      'Portal acessado pelo domínio próprio da agência com login dedicado para a equipe da Habitat Sul.',
      'Indicadores de leads captados, atendimentos em andamento e agendamentos exibidos em tempo real.',
      'Zero envio de planilhas estáticas por e-mail.',
    ],
    crmValue: 'Portal ativo',
    crmStage: 'Retenção',
  },
];

interface HeroExperienceProps {
  onExplorePlatform: () => void;
}

export function HeroExperience({ onExplorePlatform }: HeroExperienceProps) {
  const { config, openModal } = useBrand();
  const prefersReducedMotion = useReducedMotion();
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const stageY = useTransform(scrollYProgress, [0, 1], [0, prefersReducedMotion ? 0 : -28]);

  const [activeIdentityIdx, setActiveIdentityIdx] = useState(0);
  const [activeNav, setActiveNav] = useState<WorkspaceSectionId | 'all'>('all');
  const [subaccountFilter, setSubaccountFilter] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedThreadId, setSelectedThreadId] = useState<string>(WORKSPACE_THREADS[0].id);
  const [readIds, setReadIds] = useState<Record<string, boolean>>({});
  const [toolbarFeedback, setToolbarFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (config.hasCustomized || prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setActiveIdentityIdx((prev) => (prev + 1) % DEMO_IDENTITIES.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [config.hasCustomized, prefersReducedMotion]);

  const currentIdentity = config.hasCustomized
    ? {
        name: config.agencyName || 'Sua Agência',
        domain: config.customDomain,
        accent: config.primaryColor,
        secondary: config.secondaryColor,
      }
    : DEMO_IDENTITIES[activeIdentityIdx];

  const accentInk = getContrastInk(currentIdentity.accent);

  const filteredThreads = useMemo(() => {
    return WORKSPACE_THREADS.filter((t) => {
      if (activeNav !== 'all' && t.section !== activeNav) return false;
      if (subaccountFilter && t.subaccount !== subaccountFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          t.contact.toLowerCase().includes(q) ||
          t.subaccount.toLowerCase().includes(q) ||
          t.subject.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activeNav, subaccountFilter, searchTerm]);

  const selectedThread =
    filteredThreads.find((t) => t.id === selectedThreadId) ||
    filteredThreads[0] ||
    WORKSPACE_THREADS[0];

  const handleSelectThread = (threadId: string) => {
    setSelectedThreadId(threadId);
    setReadIds((prev) => ({ ...prev, [threadId]: true }));
    setToolbarFeedback(null);
  };

  const triggerToolbarAction = (message: string) => {
    setToolbarFeedback(message);
    window.setTimeout(() => {
      setToolbarFeedback((curr) => (curr === message ? null : curr));
    }, 2600);
  };

  return (
    <section
      id="descoberta"
      ref={heroRef}
      className="relative overflow-hidden bg-[#FAFAFA] pt-10 pb-16 lg:pt-16 lg:pb-24 border-b border-[#171717]/9"
    >
      <div className="graao-hero-glow absolute inset-0 pointer-events-none" aria-hidden="true" />

      {/* Centered Editorial Hero Statement (Aura-inspired hierarchy in graao identity) */}
      <div className="relative max-w-[1040px] mx-auto px-4 sm:px-6 lg:px-8 text-center flex flex-col items-center">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="mb-5"
        >
          <GraaoMark className="w-10 h-[19px]" interactive={false} />
        </motion.div>

        <motion.h1
          id="hero-title"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="font-display text-[clamp(2.4rem,5.2vw,4.35rem)] font-extrabold leading-[0.98] tracking-[-0.04em] text-[#1A1A1A] max-w-4xl"
        >
          Sua agência de marketing.{' '}
          <span className="block sm:inline">
            Agora, uma{' '}
            <span
              className="graao-animate-shiny"
              style={prefersReducedMotion ? undefined : { filter: 'url(#graao-noise)' }}
            >
              empresa de tecnologia.
            </span>
          </span>
        </motion.h1>

        <motion.p
          initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="mt-6 text-base sm:text-[18px] text-[#5C5C5C] leading-[1.6] max-w-2xl"
        >
          Tenha sua própria plataforma de CRM, marketing, vendas, atendimento, automações e inteligência artificial. Revenda para seus clientes com sua marca e transforme tecnologia em uma nova fonte de receita.
        </motion.p>

        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="mt-8 flex flex-wrap items-center justify-center gap-3"
        >
          <button
            type="button"
            onClick={() => {
              trackEvent('hero_cta_click', { origin: 'hero' });
              openModal('signup');
            }}
            className="inline-flex items-center gap-2.5 px-6 min-h-[50px] rounded-full bg-[#FF6B1A] text-[#1A1410] text-sm sm:text-base font-bold hover:bg-[#FF7F38] transition-all shadow-[0_10px_26px_-10px_rgba(255,107,26,0.78)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Criar minha plataforma</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              trackEvent('secondary_cta_click', { origin: 'hero' });
              onExplorePlatform();
            }}
            className="inline-flex items-center gap-2 px-6 min-h-[50px] rounded-full border border-[#171717]/15 bg-white text-[#1A1A1A] text-sm sm:text-base font-bold hover:border-[#171717]/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Conhecer a graao</span>
          </button>
        </motion.div>

        <motion.p
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5, delay: 0.36 }}
          className="mt-4 text-xs sm:text-sm font-mono text-[#5C5C5C]"
        >
          Sua marca. Seu domínio. Seus clientes.
        </motion.p>
      </div>

      {/* OS Workspace Strip + Full-Width Cinematic 3-Column graao Workspace Showcase */}
      <motion.div
        style={{ y: stageY }}
        initial={prefersReducedMotion ? false : { opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.75, delay: 0.38, ease: [0.22, 1, 0.36, 1] }}
        className="relative max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 mt-12 lg:mt-14"
      >
        {/* Top OS Strip inspired by Aura Section 3, wired as functional module selector */}
        <div className="mb-3 rounded-2xl bg-[#111111]/95 backdrop-blur-md border border-[#171717]/15 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-white shadow-lg">
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              <span
                className="w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-display font-extrabold"
                style={{ backgroundColor: currentIdentity.accent, color: accentInk }}
              >
                {currentIdentity.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="font-display font-bold text-white truncate max-w-[140px]">
                {currentIdentity.name}
              </span>
            </div>

            <div className="hidden md:flex items-center gap-1" role="tablist" aria-label="Módulos da janela">
              <button
                type="button"
                role="tab"
                aria-selected={activeNav === 'all'}
                onClick={() => setActiveNav('all')}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  activeNav === 'all' ? 'bg-white/12 text-white font-semibold' : 'text-[#A6A6A6] hover:text-white'
                }`}
              >
                Visão Geral
              </button>
              {WORKSPACE_NAV.slice(0, 5).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={activeNav === item.id}
                  onClick={() => {
                    setActiveNav(item.id);
                    setSubaccountFilter(null);
                  }}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    activeNav === item.id ? 'bg-white/12 text-white font-semibold' : 'text-[#A6A6A6] hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 ml-auto">
            {!config.hasCustomized ? (
              <div className="flex items-center gap-1 bg-white/8 p-0.5 rounded-full" role="tablist" aria-label="Alternar marca white label">
                {DEMO_IDENTITIES.map((demo, idx) => (
                  <button
                    key={demo.name}
                    type="button"
                    role="tab"
                    aria-selected={activeIdentityIdx === idx}
                    onClick={() => setActiveIdentityIdx(idx)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                      activeIdentityIdx === idx
                        ? 'bg-white text-[#111111]'
                        : 'text-[#A6A6A6] hover:text-white'
                    }`}
                  >
                    {demo.name.split(' ')[0]}
                  </button>
                ))}
              </div>
            ) : (
              <span className="font-mono text-[11px] text-[#1FE5F0]">
                {currentIdentity.domain}
              </span>
            )}
          </div>
        </div>

        {/* 3-Column Specular Glass Product Showcase (Aura Section 4 architecture in graao DNA) */}
        <div className="graao-glass-dark rounded-2xl border border-white/12 text-[#F5F5F5]">
          {/* Window Title Bar */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-black/35">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-[#ff5f57]" aria-hidden="true" />
              <span className="w-3 h-3 rounded-full bg-[#febc2e]" aria-hidden="true" />
              <span className="w-3 h-3 rounded-full bg-[#28c840]" aria-hidden="true" />
            </div>
            <div className="font-mono text-[11px] text-[#A6A6A6] truncate px-3">
              {currentIdentity.domain} · Central da Agência
            </div>
            <div className="font-mono text-[11px] text-[#1FE5F0] hidden sm:block">
              Demonstração ilustrativa
            </div>
          </div>

          {/* Interactive 12-Col App Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 lg:min-h-[480px]">
            {/* Col 1: Sidebar */}
            <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-white/10 bg-black/30 p-4 flex flex-col justify-between">
              <div>
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById('white-label-lab');
                    el?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-xl text-xs font-bold px-3 py-2.5 mb-4 transition-opacity hover:opacity-90 cursor-pointer"
                  style={{ backgroundColor: currentIdentity.accent, color: accentInk }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Testar com minha marca</span>
                </button>

                <nav className="space-y-1" aria-label="Navegação da subconta">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveNav('all');
                      setSubaccountFilter(null);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      activeNav === 'all' && !subaccountFilter
                        ? 'bg-white/10 text-white font-semibold'
                        : 'text-[#A6A6A6] hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span>Todas as entradas</span>
                    <span className="font-mono text-[11px] tabular-nums">{WORKSPACE_THREADS.length}</span>
                  </button>

                  {WORKSPACE_NAV.map((item) => {
                    const Icon = item.icon;
                    const active = activeNav === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveNav(item.id);
                          setSubaccountFilter(null);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-white/10 text-white font-semibold'
                            : 'text-[#A6A6A6] hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.count !== undefined && (
                          <span className="font-mono text-[11px] opacity-70 tabular-nums">{item.count}</span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="mt-6 pt-4 border-t border-white/10">
                <div className="text-[11px] font-mono text-[#A6A6A6] mb-2.5">
                  Subcontas isoladas
                </div>
                <div className="space-y-1">
                  {SUBACCOUNT_FILTERS.map((sub) => {
                    const selected = subaccountFilter === sub.name;
                    return (
                      <button
                        key={sub.name}
                        type="button"
                        onClick={() => {
                          setActiveNav('all');
                          setSubaccountFilter(selected ? null : sub.name);
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                          selected
                            ? 'bg-white/10 text-white font-semibold'
                            : 'text-[#A6A6A6] hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: sub.dotColor }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{sub.name}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>

            {/* Col 2: Conversation & Lead Stream */}
            <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/10 flex flex-col">
              <div className="p-3 border-b border-white/10">
                <label htmlFor="hero-workspace-search" className="sr-only">
                  Buscar conversa ou subconta
                </label>
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-[#A6A6A6] absolute left-3 pointer-events-none" />
                  <input
                    id="hero-workspace-search"
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Buscar conversa, subconta ou assunto"
                    className="w-full rounded-lg bg-white/[0.04] border border-white/10 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-[#A6A6A6] focus:outline-none focus:border-[#FF6B1A]"
                  />
                </div>
              </div>

              <div className="divide-y divide-white/[0.07] overflow-y-auto preview-scroll max-h-[380px] lg:max-h-[430px]">
                {filteredThreads.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#A6A6A6]">
                    Nenhuma entrada encontrada para este filtro.{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setActiveNav('all');
                        setSubaccountFilter(null);
                        setSearchTerm('');
                      }}
                      className="text-[#FF8A4C] underline ml-1 cursor-pointer"
                    >
                      Limpar filtros
                    </button>
                  </div>
                ) : (
                  filteredThreads.map((item) => {
                    const isActive = selectedThread.id === item.id;
                    const isUnread = item.unread && !readIds[item.id];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectThread(item.id)}
                        className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                          isActive ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                            {isUnread && (
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: currentIdentity.accent }}
                                aria-label="Não lida"
                              />
                            )}
                            <span className="truncate">{item.contact}</span>
                          </span>
                          <span className="font-mono text-[10px] text-[#A6A6A6] shrink-0 tabular-nums">
                            {item.time}
                          </span>
                        </div>
                        <div className="text-[11px] font-semibold text-[#D9D9D9] truncate">
                          {item.subject}
                        </div>
                        <div className="text-[11px] text-[#A6A6A6] truncate mt-0.5">
                          {item.subaccount} · {item.preview}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Col 3: Thread Reader + AI Summary */}
            <div className="lg:col-span-5 flex flex-col justify-between p-4 sm:p-5 bg-black/15">
              <div>
                {/* Action Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-white/10">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => triggerToolbarAction(`Resposta preparada para ${selectedThread.contact}`)}
                      title="Responder"
                      aria-label="Responder"
                      className="w-7 h-7 rounded-md hover:bg-white/10 inline-flex items-center justify-center text-[#D9D9D9] cursor-pointer"
                    >
                      <Reply className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerToolbarAction(`Encaminhado para equipe da ${selectedThread.subaccount}`)}
                      title="Encaminhar"
                      aria-label="Encaminhar"
                      className="w-7 h-7 rounded-md hover:bg-white/10 inline-flex items-center justify-center text-[#D9D9D9] cursor-pointer"
                    >
                      <Forward className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerToolbarAction(`Etapa confirmada: ${selectedThread.crmStage}`)}
                      title="Avançar no CRM"
                      aria-label="Avançar no CRM"
                      className="w-7 h-7 rounded-md hover:bg-white/10 inline-flex items-center justify-center text-[#D9D9D9] cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerToolbarAction('Conversa arquivada na linha do tempo')}
                      title="Arquivar"
                      aria-label="Arquivar"
                      className="w-7 h-7 rounded-md hover:bg-white/10 inline-flex items-center justify-center text-[#D9D9D9] cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <span className="font-mono text-[11px] text-[#1FE5F0]">
                    {selectedThread.crmStage} · {selectedThread.crmValue}
                  </span>
                </div>

                {toolbarFeedback && (
                  <div className="mb-3 px-3 py-1.5 rounded-lg bg-[#1FE5F0]/12 border border-[#1FE5F0]/30 text-[11px] text-[#1FE5F0] font-medium">
                    {toolbarFeedback}
                  </div>
                )}

                <AnimatePresence mode="wait">
                  <motion.div
                    key={selectedThread.id}
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <h2 className="font-display text-base sm:text-lg font-bold text-white leading-snug mb-3">
                      {selectedThread.subject}
                    </h2>

                    <div className="flex items-center justify-between gap-3 mb-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-display font-extrabold shrink-0"
                          style={{
                            backgroundColor: currentIdentity.accent,
                            color: accentInk,
                          }}
                        >
                          {selectedThread.contact.slice(0, 1)}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {selectedThread.contact}
                          </div>
                          <div className="text-[11px] text-[#A6A6A6] truncate">
                            {selectedThread.subaccount} · {selectedThread.channel} · {selectedThread.time}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* AI Summary Card (inspired by Aura "Summary by Aura") */}
                    <div className="rounded-xl bg-white/[0.04] border border-white/12 p-3.5 mb-4">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#1FE5F0] mb-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Resumo pela IA {currentIdentity.name.split(' ')[0]}</span>
                      </div>
                      <p className="text-xs text-[#E5E5E5] leading-relaxed">
                        {selectedThread.aiSummary}
                      </p>
                    </div>

                    <div className="space-y-2.5 text-xs text-[#D9D9D9] leading-relaxed">
                      {selectedThread.body.map((paragraph, i) => (
                        <p key={i} className={i === 1 ? 'text-white font-medium' : ''}>
                          {paragraph}
                        </p>
                      ))}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              <div className="mt-5 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                {selectedThread.attachment ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#A6A6A6]">
                    <Paperclip className="w-3 h-3 text-[#FF8A4C]" />
                    <span>{selectedThread.attachment}</span>
                  </span>
                ) : (
                  <span className="text-[11px] font-mono text-[#A6A6A6]">
                    Histórico salvo na subconta {selectedThread.subaccount}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => openModal('signup')}
                  className="text-xs font-bold text-[#FF8A4C] hover:underline underline-offset-4 cursor-pointer"
                >
                  Usar estrutura na minha agência →
                </button>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
