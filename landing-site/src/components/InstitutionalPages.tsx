import React from 'react';
import { ArrowLeft, Shield, FileText, Building2 } from 'lucide-react';
import { useBrand } from '../context/BrandContext';

interface InstitutionalPageProps {
  path: string;
  onBackHome: () => void;
}

const PAGE_CONTENT: Record<
  string,
  {
    eyebrow: string;
    title: string;
    summary: string;
    sections: { heading: string; body: string }[];
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  '/seguranca': {
    eyebrow: 'Segurança e privacidade',
    title: 'Arquitetura multi-tenant e conformidade com a LGPD',
    summary:
      'Como o graao organiza o isolamento lógico entre subcontas de clientes, proteção de credenciais e boas práticas de privacidade.',
    icon: Shield,
    sections: [
      {
        heading: 'Isolamento de subcontas',
        body: 'Cada cliente atendido pela sua agência possui ambiente lógico dedicado para contatos, conversas, oportunidades comerciais e bases de conhecimento de IA.',
      },
      {
        heading: 'Privacidade nas demonstrações públicas',
        body: 'No White Label Lab deste site, logotipos enviados são processados exclusivamente no navegador do visitante e não são transmitidos para servidores externos.',
      },
      {
        heading: 'Proteção de tráfego e credenciais',
        body: 'Conexões utilizam criptografia em trânsito (TLS/HTTPS) e políticas de acesso restrito por papel de usuário.',
      },
    ],
  },
  '/sobre': {
    eyebrow: 'Sobre o graao',
    title: 'Infraestrutura brasileira para transformar agências em empresas de tecnologia',
    summary:
      'O graao nasceu para eliminar a fragmentação operacional de agências de marketing e permitir que ofertem software próprio com autonomia.',
    icon: Building2,
    sections: [
      {
        heading: 'O posicionamento',
        body: 'Acreditamos que agências não precisam desenvolver software do zero nem depender de dezenas de assinaturas desconectadas para escalar entregas.',
      },
      {
        heading: 'Foco no mercado brasileiro',
        body: 'Atendimento em português, documentação aberta em doc.graao.com, integrações para WhatsApp e cobrança em cadeia via AbacatePay (Pix e cartão).',
      },
    ],
  },
  '/termos': {
    eyebrow: 'Documentos institucionais',
    title: 'Termos de Uso',
    summary:
      'Diretrizes gerais de utilização da plataforma, responsabilidades da agência administradora e condições comerciais aplicáveis.',
    icon: FileText,
    sections: [
      {
        heading: 'Relação comercial e subcontas',
        body: 'A agência contratante define sua política comercial junto aos seus clientes finais, respeitando as leis aplicáveis, políticas de mensageria e boas práticas anti-spam.',
      },
      {
        heading: 'Consulta às versões vigentes',
        body: 'Os termos contratuais completos e atualizados são apresentados formalmente no momento da contratação da conta em graao.com.',
      },
    ],
  },
  '/privacidade': {
    eyebrow: 'Documentos institucionais',
    title: 'Política de Privacidade',
    summary:
      'Transparência sobre coleta mínima de dados, consentimento de analytics e direitos dos titulares previstos na Lei Geral de Proteção de Dados.',
    icon: Shield,
    sections: [
      {
        heading: 'Minimização de dados',
        body: 'Eventos de navegação anônimos só são registrados mediante consentimento explícito e nunca incluem conteúdo de conversas, logos ou informações pessoais.',
      },
      {
        heading: 'Direitos dos titulares',
        body: 'Solicitações de acesso, correção ou exclusão podem ser encaminhadas pelos canais oficiais de atendimento da plataforma.',
      },
    ],
  },
};

export function InstitutionalPage({ path, onBackHome }: InstitutionalPageProps) {
  const { openModal } = useBrand();
  const data = PAGE_CONTENT[path] || PAGE_CONTENT['/sobre'];
  const Icon = data.icon;

  return (
    <section className="bg-[#FAFAFA] py-16 lg:py-24 min-h-[70vh]">
      <div className="max-w-[860px] mx-auto px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#5C5C5C] hover:text-[#1A1A1A] mb-8 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Voltar para a página principal</span>
        </button>

        <div className="rounded-3xl bg-white border border-[#171717]/10 p-6 sm:p-10">
          <div className="w-10 h-10 rounded-xl bg-[#FAFAFA] border border-[#171717]/10 flex items-center justify-center text-[#B8460B] mb-5">
            <Icon className="w-5 h-5" />
          </div>
          <p className="text-xs font-bold text-[#B8460B] mb-2">{data.eyebrow}</p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#1A1A1A] mb-4">
            {data.title}
          </h1>
          <p className="text-base text-[#5C5C5C] leading-relaxed mb-8 pb-8 border-b border-[#171717]/10">
            {data.summary}
          </p>

          <div className="space-y-6 mb-10">
            {data.sections.map((sec) => (
              <div key={sec.heading}>
                <h2 className="font-display text-lg font-bold text-[#1A1A1A] mb-1.5">
                  {sec.heading}
                </h2>
                <p className="text-sm sm:text-base text-[#5C5C5C] leading-relaxed">{sec.body}</p>
              </div>
            ))}
          </div>

          <div className="pt-6 border-t border-[#171717]/10 flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={onBackHome}
              className="px-5 py-2.5 rounded-full border border-[#171717]/15 text-xs sm:text-sm font-semibold text-[#1A1A1A] hover:bg-[#F4F4F4] cursor-pointer"
            >
              Explorar a plataforma
            </button>
            <button
              type="button"
              onClick={() => openModal('contact', `Contato via ${path}`)}
              className="px-6 py-2.5 rounded-full bg-[#FF6B1A] text-[#1A1410] text-xs sm:text-sm font-bold hover:bg-[#FF7F38] cursor-pointer"
            >
              Falar com a equipe
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
