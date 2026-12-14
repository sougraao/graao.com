export interface MegaMenuCategory {
  id: string;
  title: string;
  description: string;
  route: string;
  sectionAnchor: string;
  items: string[];
}

export const MEGA_MENU_CATEGORIES: MegaMenuCategory[] = [
  {
    id: 'marketing',
    title: 'Marketing',
    description: 'Sites, landing pages, funis, formulários e presença digital unificada.',
    route: '/produto',
    sectionAnchor: '#ecossistema',
    items: ['Sites e Landing Pages', 'Funis de Captação', 'Formulários e Pesquisas', 'Prospecção e Redes'],
  },
  {
    id: 'atendimento',
    title: 'Atendimento',
    description: 'Caixa de entrada unificada com WhatsApp, chat, e-mail e histórico completo.',
    route: '/produto',
    sectionAnchor: '#ecossistema',
    items: ['WhatsApp Integrado', 'Caixa Unificada', 'E-mail e Webchat', 'Histórico por Contato'],
  },
  {
    id: 'vendas',
    title: 'Vendas',
    description: 'CRM visual, pipelines comerciais, agenda, propostas e cobranças.',
    route: '/produto',
    sectionAnchor: '#ecossistema',
    items: ['CRM Multi-funil', 'Agenda e Reservas', 'Orçamentos e Contratos', 'Faturas e Pagamentos'],
  },
  {
    id: 'automacoes',
    title: 'Automações',
    description: 'Workflows visuais para follow-up, distribuição de leads e reativação.',
    route: '/produto',
    sectionAnchor: '#ecossistema',
    items: ['Construtor de Workflows', 'Follow-ups Automáticos', 'Lembretes de Agenda', 'Roleta de Oportunidades'],
  },
  {
    id: 'ia',
    title: 'Inteligência artificial',
    description: 'Agentes treinados na base de conhecimento de cada empresa cliente.',
    route: '/produto',
    sectionAnchor: '#ia-aplicada',
    items: ['Agent Studio', 'Bases de Conhecimento', 'Qualificação 24h', 'Conexão com Ferramentas (MCP)'],
  },
  {
    id: 'relacionamento',
    title: 'Relacionamento',
    description: 'Gestão de reputação, fidelidade, cursos, comunidades e portal do cliente.',
    route: '/produto',
    sectionAnchor: '#ecossistema',
    items: ['Gestão de Avaliações', 'Cursos e Membros', 'Comunidades', 'Portal do Cliente'],
  },
  {
    id: 'white-label',
    title: 'White label',
    description: 'Domínio próprio, identidade visual da agência e gestão de subcontas.',
    route: '/white-label',
    sectionAnchor: '#white-label-lab',
    items: ['Domínio Personalizado', 'Identidade e Cores', 'Subcontas Isoladas', 'Tela de Login Própria'],
  },
];

export interface JourneyStage {
  id: 'atraia' | 'converse' | 'venda' | 'automatize' | 'fidelize';
  step: string;
  label: string;
  headline: string;
  summary: string;
  tools: string[];
  previewTitle: string;
  previewSubtitle: string;
}

export const JOURNEY_STAGES: JourneyStage[] = [
  {
    id: 'atraia',
    step: '01',
    label: 'Atraia',
    headline: 'Captação estruturada antes do primeiro oi.',
    summary: 'Páginas, funis, formulários e pontos de entrada conectados diretamente à base do cliente, sem colagens de plugins.',
    tools: ['Sites', 'Landing pages', 'Funis', 'Formulários', 'Pesquisas', 'Blogs', 'Prospecção', 'Redes sociais'],
    previewTitle: 'Landing Page · Campanha Diagnóstico',
    previewSubtitle: 'Formulário conectado em tempo real ao funil comercial',
  },
  {
    id: 'converse',
    step: '02',
    label: 'Converse',
    headline: 'Cada canal converge para uma única caixa de entrada.',
    summary: 'WhatsApp, e-mail, chat do site e mensagens diretas organizados por contato, com contexto de campanha e apoio de agentes de IA.',
    tools: ['WhatsApp', 'Caixa de entrada', 'E-mail', 'Chat', 'Histórico de atendimento', 'Agentes de IA'],
    previewTitle: 'Caixa Unificada · Atendimento Multicanal',
    previewSubtitle: 'Histórico único entre agente humano, IA e canal de origem',
  },
  {
    id: 'venda',
    step: '03',
    label: 'Venda',
    headline: 'Conversas se transformam em oportunidades mensuráveis.',
    summary: 'Pipelines visuais, agendamento integrado, envio de orçamentos, contratos e cobranças dentro do mesmo ambiente.',
    tools: ['CRM', 'Funis comerciais', 'Agenda', 'Orçamentos', 'Contratos', 'Faturas', 'Pagamentos'],
    previewTitle: 'CRM Comercial · Pipeline Ativo',
    previewSubtitle: 'Movimentação automática de etapas com agenda e proposta vinculadas',
  },
  {
    id: 'automatize',
    step: '04',
    label: 'Automatize',
    headline: 'Processos repetitivos deixam de depender de memória humana.',
    summary: 'Workflows acionados por eventos reais disparam follow-ups, lembretes de consulta, distribuição de leads e reativação de base.',
    tools: ['Workflows', 'Follow-ups', 'Lembretes', 'Campanhas', 'Reativação de contatos', 'Distribuição de oportunidades'],
    previewTitle: 'Motor de Workflows · Sequência Ativa',
    previewSubtitle: 'Gatilho de formulário → qualificação IA → agenda → lembrete WhatsApp',
  },
  {
    id: 'fidelize',
    step: '05',
    label: 'Fidelize',
    headline: 'O pós-venda sustenta a retenção do seu cliente.',
    summary: 'Solicitação de avaliações, programas de fidelidade, áreas de membros, cursos, comunidades e portal dedicado para clientes.',
    tools: ['Avaliações', 'Fidelidade', 'Cursos', 'Comunidades', 'Áreas de membros', 'Portal do cliente'],
    previewTitle: 'Portal de Relacionamento · Pós-venda',
    previewSubtitle: 'Pesquisa de satisfação, reputação local e acesso a materiais',
  },
];

export interface AISegmentConfig {
  id: 'clinica' | 'imobiliaria' | 'restaurante' | 'agencia' | 'infoprodutor';
  label: string;
  sampleCompany: string;
  agentName: string;
  knowledgeSource: string;
  suggestedQuestions: string[];
  responses: Record<string, { reply: string; actionLog: string }>;
}

export const AI_PLAYGROUND_SEGMENTS: AISegmentConfig[] = [
  {
    id: 'clinica',
    label: 'Clínica',
    sampleCompany: 'Clínica Lúmen (Empresa fictícia demonstrativa)',
    agentName: 'Assistente de Triagem e Agenda',
    knowledgeSource: 'Base: Especialidades, convênios aceitos, preparo de exames e agenda médica.',
    suggestedQuestions: [
      'Quais horários estão disponíveis?',
      'Como funciona o serviço?',
      'Gostaria de agendar uma visita.',
      'Quero receber mais informações.',
    ],
    responses: {
      'Quais horários estão disponíveis?': {
        reply: 'Temos horários disponíveis amanhã às 09h30 e às 15h00 com a Dra. Helena, ou na quinta-feira pela manhã. Qual período funciona melhor para você?',
        actionLog: 'Consulta à agenda em tempo real · Lead marcado como "Interesse em agendamento"',
      },
      'Como funciona o serviço?': {
        reply: 'A avaliação inicial dura cerca de 40 minutos e inclui análise clínica completa e plano de acompanhamento personalizado. Posso verificar a disponibilidade para essa semana?',
        actionLog: 'Resposta baseada no documento "Protocolo de Primeira Consulta.pdf"',
      },
      'Gostaria de agendar uma visita.': {
        reply: 'Perfeito. Para reservar seu horário na agenda da clínica, me confirme seu nome completo e se prefere atendimento particular ou via convênio.',
        actionLog: 'Gatilho de fluxo: pré-reserva no CRM + lembrete automático 24h antes',
      },
      'Quero receber mais informações.': {
        reply: 'Posso enviar o guia de especialidades e orientações de preparo direto por aqui. Você procura atendimento em dermatologia clínica ou estética?',
        actionLog: 'Qualificação de interesse registrada nos campos personalizados do contato',
      },
    },
  },
  {
    id: 'imobiliaria',
    label: 'Imobiliária',
    sampleCompany: 'Habitat Sul Imóveis (Empresa fictícia demonstrativa)',
    agentName: 'Agente de Qualificação Imobiliária',
    knowledgeSource: 'Base: Catálogo de imóveis, bairros, regras de financiamento e agenda de corretores.',
    suggestedQuestions: [
      'Quais horários estão disponíveis?',
      'Como funciona o serviço?',
      'Gostaria de agendar uma visita.',
      'Quero receber mais informações.',
    ],
    responses: {
      'Quais horários estão disponíveis?': {
        reply: 'Nosso corretor especialista na região tem janelas para visita presencial amanhã às 10h30 e às 16h30. Prefere manhã ou final da tarde?',
        actionLog: 'Agenda do corretor responsável consultada · Imóvel vinculado ao negócio',
      },
      'Como funciona o serviço?': {
        reply: 'Fazemos uma seleção de acordo com seu perfil de busca, organizamos o roteiro de visitas e acompanhamos toda a etapa de proposta e documentação.',
        actionLog: 'Base consultada: "Fluxo de Atendimento Comprador"',
      },
      'Gostaria de agendar uma visita.': {
        reply: 'Ótimo. Você busca imóvel para moradia ou investimento, e qual faixa de metragem ou número de dormitórios considera ideal?',
        actionLog: 'Oportunidade criada na etapa "Qualificação" do CRM imobiliário',
      },
      'Quero receber mais informações.': {
        reply: 'Posso compartilhar a ficha técnica, planta e condições de pagamento do empreendimento. Deseja receber por aqui ou também por e-mail?',
        actionLog: 'Envio de material catalogado + notificação ao corretor da carteira',
      },
    },
  },
  {
    id: 'restaurante',
    label: 'Restaurante',
    sampleCompany: 'Bistrô Maré (Empresa fictícia demonstrativa)',
    agentName: 'Concierge de Reservas e Cardápio',
    knowledgeSource: 'Base: Cardápio atualizado, opções com restrições, horários e mapa de mesas.',
    suggestedQuestions: [
      'Quais horários estão disponíveis?',
      'Como funciona o serviço?',
      'Gostaria de agendar uma visita.',
      'Quero receber mais informações.',
    ],
    responses: {
      'Quais horários estão disponíveis?': {
        reply: 'Para hoje à noite temos mesas disponíveis às 19h30 e às 21h15 no salão interno. Para quantas pessoas seria a reserva?',
        actionLog: 'Disponibilidade de reservas verificada · Segmentação por turno',
      },
      'Como funciona o serviço?': {
        reply: 'Trabalhamos com menu à la carte no almoço executivo e jantar, além de menu degustação mediante reserva antecipada. Temos opções vegetarianas e sem glúten.',
        actionLog: 'Resposta extraída da base "Cardápio & Operação Salão"',
      },
      'Gostaria de agendar uma visita.': {
        reply: 'Com prazer. Me informe a data desejada, o horário e a quantidade de lugares para confirmarmos sua mesa no sistema.',
        actionLog: 'Pré-reserva iniciada · Confirmação programada por WhatsApp',
      },
      'Quero receber mais informações.': {
        reply: 'Posso te enviar o cardápio da temporada e a carta de bebidas. É para um jantar casual ou celebração em grupo?',
        actionLog: 'Tag "Evento/Grupo" avaliada para direcionamento comercial',
      },
    },
  },
  {
    id: 'agencia',
    label: 'Agência',
    sampleCompany: 'Norte Performance (Empresa fictícia demonstrativa)',
    agentName: 'Consultor de Diagnóstico Comercial',
    knowledgeSource: 'Base: Escopos da agência, modelo de implantação e agenda de reuniões estratégicas.',
    suggestedQuestions: [
      'Quais horários estão disponíveis?',
      'Como funciona o serviço?',
      'Gostaria de agendar uma visita.',
      'Quero receber mais informações.',
    ],
    responses: {
      'Quais horários estão disponíveis?': {
        reply: 'Temos horários para uma reunião de diagnóstico nesta quarta às 14h00 ou quinta às 11h00. Qual se encaixa melhor na sua rotina?',
        actionLog: 'Link de agenda da equipe comercial sincronizado via CRM',
      },
      'Como funciona o serviço?': {
        reply: 'Unimos gestão de tráfego, estruturação de funis e implantação do seu ambiente de CRM e atendimento com IA sob a marca da operação.',
        actionLog: 'Base consultada: "Portfólio Comercial da Agência"',
      },
      'Gostaria de agendar uma visita.': {
        reply: 'Excelente. Para direcionar o especialista certo para a conversa, qual é o segmento da sua empresa e quantos atendimentos recebem por semana?',
        actionLog: 'Lead qualificado automaticamente e movido para "Reunião Agendada"',
      },
      'Quero receber mais informações.': {
        reply: 'Posso detalhar como estruturamos a operação de aquisição e atendimento. Você já utiliza algum CRM ou centraliza tudo no WhatsApp hoje?',
        actionLog: 'Campo "Maturidade Operacional" atualizado na ficha do contato',
      },
    },
  },
  {
    id: 'infoprodutor',
    label: 'Infoprodutor',
    sampleCompany: 'Instituto Forma (Empresa fictícia demonstrativa)',
    agentName: 'Especialista de Matrículas e Suporte',
    knowledgeSource: 'Base: Conteúdo programático, formatos de pagamento, acesso à área de membros e suporte.',
    suggestedQuestions: [
      'Quais horários estão disponíveis?',
      'Como funciona o serviço?',
      'Gostaria de agendar uma visita.',
      'Quero receber mais informações.',
    ],
    responses: {
      'Quais horários estão disponíveis?': {
        reply: 'Nossas sessões tira-dúvidas sobre a formação acontecem diariamente às 10h00 e às 17h00 com nossa equipe de consultores educacionais.',
        actionLog: 'Consulta à agenda de consultoria de matrículas',
      },
      'Como funciona o serviço?': {
        reply: 'A formação combina aulas gravadas na área de membros, comunidade exclusiva de alunos e encontros práticos ao vivo durante o ciclo.',
        actionLog: 'Base consultada: "Ementa e Regras da Comunidade"',
      },
      'Gostaria de agendar uma visita.': {
        reply: 'Posso reservar uma conversa rápida por vídeo para avaliar se a trilha faz sentido para o seu momento atual. Prefere manhã ou tarde?',
        actionLog: 'Agendamento de call consultiva vinculado ao funil de matrículas',
      },
      'Quero receber mais informações.': {
        reply: 'Envio agora o resumo dos módulos e as condições de pagamento via Pix ou cartão. Você busca aplicar o método em equipe ou atuação individual?',
        actionLog: 'Segmentação de aluno registrada para sequência de follow-up',
      },
    },
  },
];

export interface SellableSolution {
  id: string;
  name: string;
  problem: string;
  audience: string;
  tools: string[];
  benefit: string;
  setupExample: string;
  illustrativePrice: number;
}

export const SELLABLE_SOLUTIONS: SellableSolution[] = [
  {
    id: 'crm-personalizado',
    name: 'CRM personalizado',
    problem: 'Leads perdidos em planilhas, conversas soltas e falta de previsibilidade comercial.',
    audience: 'Empresas de serviços, B2B e times comerciais locais.',
    tools: ['CRM', 'Funis comerciais', 'Formulários', 'Relatórios'],
    benefit: 'A agência entrega visibilidade de ponta a ponta sobre o retorno das campanhas.',
    setupExample: 'Pipeline com 5 etapas, captura automática de anúncios e metas por vendedor.',
    illustrativePrice: 397,
  },
  {
    id: 'atendimento-inteligente',
    name: 'Atendimento inteligente',
    problem: 'Demora para responder fora do horário comercial e perda de oportunidades quentes.',
    audience: 'Clínicas, comércios, escritórios e prestadores com alto volume no WhatsApp.',
    tools: ['WhatsApp', 'Caixa de entrada', 'Agentes de IA', 'Base de conhecimento'],
    benefit: 'Respostas rápidas com contexto real do negócio e transição organizada para humanos.',
    setupExample: 'Agente treinado no catálogo da empresa + distribuição por departamento.',
    illustrativePrice: 597,
  },
  {
    id: 'secretaria-virtual',
    name: 'Secretária virtual',
    problem: 'No-shows frequentes e agenda operada manualmente por mensagens soltas.',
    audience: 'Clínicas médicas, odontológicas, estética, consultorias e salões.',
    tools: ['Agenda', 'Agentes de IA', 'WhatsApp', 'Lembretes'],
    benefit: 'Confirmação automática de horários e redução de faltas sem sobrecarregar a recepção.',
    setupExample: 'Agenda conectada com confirmação 24h e 2h antes + reagendamento guiado.',
    illustrativePrice: 497,
  },
  {
    id: 'automacao-comercial',
    name: 'Automação comercial',
    problem: 'Equipe esquece de fazer follow-up após o primeiro contato ou envio de proposta.',
    audience: 'Imobiliárias, concessionárias, energia solar e negócios de venda consultiva.',
    tools: ['Workflows', 'Follow-ups', 'E-mail', 'Reativação'],
    benefit: 'Sequências consistentes mantêm a conversa ativa até a tomada de decisão.',
    setupExample: 'Cadência de 7 dias multicanal disparada ao mover card para "Proposta enviada".',
    illustrativePrice: 447,
  },
  {
    id: 'gestao-reputacao',
    name: 'Gestão de reputação',
    problem: 'Empresas com ótimo serviço presencial, mas poucas avaliações públicas recentes.',
    audience: 'Restaurantes, clínicas, academias e negócios locais.',
    tools: ['Avaliações', 'Workflows', 'WhatsApp', 'Pesquisas'],
    benefit: 'Convites automáticos pós-atendimento aumentam a prova pública do negócio local.',
    setupExample: 'Disparo automático após conclusão de atendimento solicitando feedback.',
    illustrativePrice: 297,
  },
  {
    id: 'site-inteligente',
    name: 'Site inteligente',
    problem: 'Sites institucionais estáticos que não capturam dados nem conectam ao atendimento.',
    audience: 'PMEs e profissionais liberais em estruturação digital.',
    tools: ['Sites', 'Landing pages', 'Webchat', 'CRM'],
    benefit: 'Presença digital já nasce integrada ao funil de vendas e caixa de entrada.',
    setupExample: 'Página institucional + formulário inteligente + chat conectado ao WhatsApp.',
    illustrativePrice: 347,
  },
  {
    id: 'plataforma-infoprodutores',
    name: 'Plataforma para infoprodutores',
    problem: 'Ferramentas separadas para página de captura, disparos, pagamento e área de alunos.',
    audience: 'Experts, mentorias, escolas digitais e criadores de cursos.',
    tools: ['Cursos', 'Comunidades', 'Funis', 'Pagamentos'],
    benefit: 'Centraliza venda, entrega de conteúdo e relacionamento em um único ambiente.',
    setupExample: 'Funil de aplicação + área de membros + comunidade + cobrança recorrente.',
    illustrativePrice: 697,
  },
  {
    id: 'sistema-fidelizacao',
    name: 'Sistema de fidelização',
    problem: 'Custo alto para atrair novos clientes enquanto a base antiga não recompra.',
    audience: 'Varejo recorrente, gastronomia, estética e bem-estar.',
    tools: ['Campanhas', 'Fidelidade', 'Reativação', 'Portal do cliente'],
    benefit: 'Campanhas de retorno programado aumentam a frequência de compra da base existente.',
    setupExample: 'Reativação automática para contatos inativos há 45 dias com oferta segmentada.',
    illustrativePrice: 397,
  },
  {
    id: 'marketing-360',
    name: 'Marketing 360',
    problem: 'Cliente contrata tráfego, site, CRM e automação em fornecedores diferentes que não conversam.',
    audience: 'Empresas em expansão que buscam um parceiro único de tecnologia e aquisição.',
    tools: ['CRM', 'WhatsApp', 'Sites', 'IA', 'Workflows', 'Pagamentos'],
    benefit: 'Posiciona a agência como infraestrutura estratégica, elevando retenção e ticket.',
    setupExample: 'Ecossistema completo com marca da agência gerenciado em subconta dedicada.',
    illustrativePrice: 997,
  },
];

export interface BuilderModule {
  id: string;
  label: string;
  category: string;
  illustrativeWeight: number;
}

export const BUILDER_MODULES: BuilderModule[] = [
  { id: 'crm', label: 'CRM', category: 'Vendas', illustrativeWeight: 180 },
  { id: 'whatsapp', label: 'WhatsApp', category: 'Atendimento', illustrativeWeight: 150 },
  { id: 'ia', label: 'Agentes de IA', category: 'Inteligência', illustrativeWeight: 220 },
  { id: 'agenda', label: 'Agenda', category: 'Vendas', illustrativeWeight: 90 },
  { id: 'workflows', label: 'Automações', category: 'Operação', illustrativeWeight: 140 },
  { id: 'sites', label: 'Sites e Funis', category: 'Aquisição', illustrativeWeight: 160 },
  { id: 'pagamentos', label: 'Pagamentos', category: 'Financeiro', illustrativeWeight: 90 },
  { id: 'reputacao', label: 'Avaliações e Fidelidade', category: 'Retenção', illustrativeWeight: 110 },
];

export interface IndustryProfile {
  id: string;
  label: string;
  sampleBusiness: string;
  headline: string;
  commercialNeed: string;
  recommendedModules: string[];
  workflowChain: string[];
  automationExample: string;
  contextualCta: string;
}

export const INDUSTRY_PROFILES: IndustryProfile[] = [
  {
    id: 'clinicas',
    label: 'Clínicas',
    sampleBusiness: 'Clínica Lúmen · Saúde & Estética (Exemplo ilustrativo)',
    headline: 'Menos faltas na agenda, mais previsibilidade no atendimento.',
    commercialNeed: 'Centralizar agendamentos vindos de anúncios, responder dúvidas de procedimentos e confirmar horários automaticamente.',
    recommendedModules: ['WhatsApp integrado', 'Agente de triagem', 'Agenda médica', 'Lembretes automáticos'],
    workflowChain: ['Captação', 'Atendimento', 'Agendamento', 'Lembrete', 'Acompanhamento'],
    automationExample: 'Quando um paciente preenche o formulário de avaliação, recebe resposta imediata, escolhe horário e recebe confirmação 24h antes.',
    contextualCta: 'Estruturar solução para clínicas',
  },
  {
    id: 'imobiliarias',
    label: 'Imobiliárias',
    sampleBusiness: 'Habitat Sul · Corretagem (Exemplo ilustrativo)',
    headline: 'Qualificação antes da visita e histórico completo por imóvel.',
    commercialNeed: 'Evitar que leads de portais e anúncios esfriem sem resposta e organizar a distribuição justa entre corretores.',
    recommendedModules: ['CRM multi-etapas', 'Roleta de corretores', 'IA de qualificação', 'Follow-up de propostas'],
    workflowChain: ['Captação', 'Qualificação', 'Visita', 'Negociação', 'Follow-up'],
    automationExample: 'Lead entra pelo anúncio do empreendimento, IA coleta perfil de busca, distribui para o corretor da vez e agenda visita.',
    contextualCta: 'Estruturar solução para imobiliárias',
  },
  {
    id: 'restaurantes',
    label: 'Restaurantes',
    sampleBusiness: 'Bistrô Maré · Gastronomia (Exemplo ilustrativo)',
    headline: 'Reservas organizadas e base própria de clientes recorrentes.',
    commercialNeed: 'Automatizar dúvidas sobre cardápio e horários de pico, gerir reservas e estimular retorno de clientes frequentes.',
    recommendedModules: ['Atendimento WhatsApp', 'Agenda de reservas', 'Gestão de avaliações', 'Campanhas de retorno'],
    workflowChain: ['Descoberta', 'Reserva', 'Experiência', 'Avaliação', 'Retorno'],
    automationExample: 'Após o jantar, o sistema envia convite gentil para avaliação e inclui o contato em campanhas sazonais.',
    contextualCta: 'Estruturar solução para restaurantes',
  },
  {
    id: 'infoprodutores',
    label: 'Infoprodutores',
    sampleBusiness: 'Instituto Forma · Educação Digital (Exemplo ilustrativo)',
    headline: 'Funil, matrícula, comunidade e cobrança sob o mesmo teto.',
    commercialNeed: 'Reduzir a colagem de dezenas de ferramentas entre página de captura, atendimento comercial e entrega de aulas.',
    recommendedModules: ['Funis e Landing Pages', 'Área de membros', 'Comunidades', 'Pagamentos e recuperação'],
    workflowChain: ['Inscrição', 'Qualificação', 'Matrícula', 'Acesso', 'Comunidade'],
    automationExample: 'Checkout abandonado ou boleto gerado aciona sequência automatizada de apoio no WhatsApp e e-mail.',
    contextualCta: 'Estruturar solução para infoprodutores',
  },
  {
    id: 'servicos',
    label: 'Prestadores de serviços',
    sampleBusiness: 'Engenharia Prisma · B2B e Consultoria (Exemplo ilustrativo)',
    headline: 'Orçamentos acompanhados e zero oportunidade esquecida.',
    commercialNeed: 'Padronizar o envio de propostas comerciais e manter acompanhamento profissional sem depender de planilhas.',
    recommendedModules: ['CRM', 'Orçamentos e contratos', 'Follow-ups automáticos', 'Faturamento'],
    workflowChain: ['Diagnóstico', 'Proposta', 'Follow-up', 'Contrato', 'Cobrança'],
    automationExample: 'Proposta enviada sem resposta em 48h dispara lembrete contextual personalizado com o nome do responsável.',
    contextualCta: 'Estruturar solução para serviços',
  },
  {
    id: 'locais',
    label: 'Negócios locais',
    sampleBusiness: 'Rede Urbana · Comércio e Serviços (Exemplo ilustrativo)',
    headline: 'Tecnologia acessível para quem precisa vender todos os dias.',
    commercialNeed: 'Oferecer presença profissional, atendimento ágil no WhatsApp e controle simples de clientes sem complexidade técnica.',
    recommendedModules: ['Site inteligente', 'Caixa de entrada', 'CRM simples', 'Gestão de reputação'],
    workflowChain: ['Busca local', 'Conversa', 'Orçamento', 'Venda', 'Avaliação'],
    automationExample: 'Mensagem recebida fora do expediente recebe resposta útil e agenda retorno logo na abertura da loja.',
    contextualCta: 'Estruturar solução para negócios locais',
  },
  {
    id: 'agencias',
    label: 'Agências',
    sampleBusiness: 'Operação da própria agência',
    headline: 'Sua própria vitrine comercial e implantação padronizada.',
    commercialNeed: 'Gerenciar o funil da própria agência, demonstrar a plataforma ao vivo e replicar modelos prontos para novos clientes.',
    recommendedModules: ['White Label completo', 'Snapshots e modelos', 'Portal do cliente', 'Gestão de subcontas'],
    workflowChain: ['Prospecção', 'Demonstração', 'Onboarding', 'Subconta', 'Recorrência'],
    automationExample: 'Novo contrato fechado cria ambiente padronizado para o cliente com funis e fluxos base já configurados.',
    contextualCta: 'Estruturar minha agência',
  },
];

/**
 * Planos da agência pela tabela de limites de 09/12/2026: nada é ilimitado. Preços, limites e recursos são os de
 * `agencyPlans`, `planLimits`, `overagePrices` e `trialQuotaShare` em `ui/agency-data.js`: mudou lá, muda aqui
 * (test/landing.test.mjs confere). O `id` é o slug que o login entende em `/login?plano=<id>`.
 */
export type AgencyPlanId = 'starter' | 'growth' | 'agency-pro';

export interface AgencyPlan {
  id: AgencyPlanId;
  name: string;
  price: number;
  kicker: string;
  tagline: string;
  /** Subcontas ativas, usuários com login, contatos somando as subcontas e chamadas de API e MCP por minuto. */
  limits: { subaccounts: number; users: number; contacts: number; apiPerMinute: number };
  /** Cota do mês somando as subcontas; o que passar sai da carteira da agência. */
  monthly: { emails: number; whatsapp: number; actions: number; searches: number; storageGb: number };
  /** `apps`: app desktop e app de celular com a marca da agência, um degrau só. */
  features: { apps: boolean; rebilling: boolean; saas: boolean; apiCreate: boolean };
  lines: string[];
  featured: boolean;
}

export const AGENCY_PLANS: AgencyPlan[] = [
  {
    id: 'starter',
    name: 'Starter',
    price: 97,
    kicker: 'Para começar',
    tagline: 'Para colocar os primeiros clientes dentro da sua plataforma.',
    limits: { subaccounts: 3, users: 10, contacts: 7500, apiPerMinute: 60 },
    monthly: { emails: 5000, whatsapp: 10000, actions: 20000, searches: 50, storageGb: 10 },
    features: { apps: false, rebilling: false, saas: false, apiCreate: false },
    lines: [
      'Todas as ferramentas em cada subconta',
      'Sua marca, seu logotipo e o seu domínio',
      'WhatsApp por QR Code em cada subconta',
      'API e servidor MCP para Claude e ChatGPT',
    ],
    featured: false,
  },
  {
    id: 'growth',
    name: 'Growth',
    price: 297,
    kicker: 'Recomendado',
    tagline: 'Para a agência que está crescendo a carteira todo mês.',
    limits: { subaccounts: 15, users: 50, contacts: 75000, apiPerMinute: 120 },
    monthly: { emails: 15000, whatsapp: 50000, actions: 100000, searches: 200, storageGb: 50 },
    features: { apps: true, rebilling: true, saas: false, apiCreate: false },
    lines: [
      'Tudo do Starter',
      'Apps desktop e celular com a sua marca',
      'Repasse de IA e e-mail aos clientes com a sua margem',
    ],
    featured: true,
  },
  {
    id: 'agency-pro',
    name: 'Agency Pro',
    price: 497,
    kicker: 'Para revender como software',
    tagline: 'Para vender o graao como o software da sua agência.',
    limits: { subaccounts: 50, users: 200, contacts: 500000, apiPerMinute: 300 },
    monthly: { emails: 25000, whatsapp: 150000, actions: 300000, searches: 300, storageGb: 200 },
    features: { apps: true, rebilling: true, saas: true, apiCreate: true },
    lines: [
      'Tudo do Growth',
      'Modo SaaS: seus planos, assinatura e cobrança automática dos clientes',
      'Suspensão e reativação automáticas de quem não paga',
      'Criação de subcontas pela API e pelo MCP',
    ],
    featured: false,
  },
];

/** Acima dos três planos, sem limites de tabela: combinado com o time pelo modal de contato. */
export const ENTERPRISE_PLAN = {
  id: 'enterprise',
  name: 'Enterprise',
  kicker: 'Para operações grandes',
  price: 'Sob medida',
  priceNote: 'a partir de R$ 1.497/mês',
  tagline: 'Para redes, franquias e operações com mais de 50 clientes.',
  lines: [
    'Tudo do Agency Pro',
    'Subcontas, usuários e contatos combinados em contrato',
    'Implantação e treinamento feitos pelo time do graao',
  ],
  cta: 'Fale com a gente',
  contactNote: 'Plano Enterprise: rede, franquia ou mais de 50 clientes',
};

/** Preço do que passar da cota do mês, na carteira da agência: R$ por mil (e-mails, mensagens, ações, contatos), por busca e por GB. */
export const OVERAGE_PRICES = { emails: 6, whatsapp: 10, actions: 2, contacts: 15, searches: 0.4, storageGb: 0.5 };
/** No teste de 15 dias vale a estrutura do plano e esta fração de cada cota do mês, sem excedente. */
export const TRIAL_QUOTA_SHARE = 0.2;

/** Botão "Começar 15 dias grátis": o login guarda o plano até a tela de plano, depois do Google e do celular. */
export const signupHref = (id: AgencyPlanId) => `/login?plano=${id}`;

/** 10 → "10"; 7500 → "7,5 mil"; 75000 → "75 mil". */
export const formatCount = (value: number) => (value >= 1000 ? `${String(value / 1000).replace('.', ',')} mil` : String(value));

const brl = (value: number) => `R$ ${Number.isInteger(value) ? value : value.toFixed(2).replace('.', ',')}`;

/** O tamanho da operação que cada cartão mostra: subcontas, usuários e contatos. */
export const planStats = (plan: AgencyPlan) => [
  { value: formatCount(plan.limits.subaccounts), label: 'subcontas' },
  { value: formatCount(plan.limits.users), label: 'usuários' },
  { value: formatCount(plan.limits.contacts), label: 'contatos' },
];

/** O que vem em todos os planos e nenhuma das ferramentas comparadas oferece em português. */
export const COMMUNITY_PERKS = [
  {
    id: 'comunidade',
    title: 'Comunidade ativa',
    text: 'Donos de agência trocando o que funciona de verdade: oferta, preço, nicho e operação.',
  },
  {
    id: 'setups',
    title: 'Setups compartilhados',
    text: 'Funis, automações, formulários e agentes que outras agências já validaram, prontos para instalar.',
  },
  {
    id: 'call',
    title: 'Call diária de tira-dúvidas',
    text: 'Ao vivo, todo dia. Traga a sua dúvida e a sua tela, e resolva a configuração junto com quem entende.',
  },
  {
    id: 'academy',
    title: 'Academy gratuita',
    text: 'Cursos gratuitos para agências, do primeiro cliente na plataforma à operação vendendo recorrência.',
  },
];

type PlanValues = [string, string, string];
const byPlan = (value: (plan: AgencyPlan) => string) => AGENCY_PLANS.map(value) as PlanValues;
const includedIn = (has: (plan: AgencyPlan) => boolean) => byPlan((plan) => (has(plan) ? 'sim' : 'não'));

/** Tabela "o que muda de um plano para o outro": uma linha por limite e por recurso. */
export const PLAN_MATRIX: { title: string; rows: { label: string; values: PlanValues }[] }[] = [
  {
    title: 'Tamanho da operação',
    rows: [
      { label: 'Subcontas ativas', values: byPlan((plan) => formatCount(plan.limits.subaccounts)) },
      { label: 'Usuários com login', values: byPlan((plan) => formatCount(plan.limits.users)) },
      { label: 'Contatos, somando as subcontas', values: byPlan((plan) => formatCount(plan.limits.contacts)) },
      { label: 'Chamadas de API e MCP', values: byPlan((plan) => `${plan.limits.apiPerMinute} por minuto`) },
    ],
  },
  {
    title: 'Por mês, somando as subcontas',
    rows: [
      { label: 'E-mails enviados', values: byPlan((plan) => formatCount(plan.monthly.emails)) },
      { label: 'Mensagens enviadas pelo WhatsApp', values: byPlan((plan) => formatCount(plan.monthly.whatsapp)) },
      { label: 'Ações automáticas: passos de automação e respostas da IA', values: byPlan((plan) => formatCount(plan.monthly.actions)) },
      { label: 'Buscas de prospecção', values: byPlan((plan) => formatCount(plan.monthly.searches)) },
      { label: 'Armazenamento', values: byPlan((plan) => `${plan.monthly.storageGb} GB`) },
    ],
  },
  {
    title: 'Recursos',
    rows: [
      { label: 'CRM, WhatsApp, agenda, sites, automações, IA e cobrança', values: includedIn(() => true) },
      { label: 'Sua marca e o seu domínio', values: includedIn(() => true) },
      { label: 'Comunidade, call diária e Academy', values: includedIn(() => true) },
      { label: 'Apps desktop e celular com a sua marca', values: includedIn((plan) => plan.features.apps) },
      { label: 'Repasse de consumo com margem', values: includedIn((plan) => plan.features.rebilling) },
      { label: 'Modo SaaS: planos e cobrança dos clientes', values: includedIn((plan) => plan.features.saas) },
      { label: 'Criar subcontas pela API e pelo MCP', values: includedIn((plan) => plan.features.apiCreate) },
    ],
  },
];

/**
 * Comparativo com as ferramentas que as agências costumam juntar. Preços públicos conferidos de novo em
 * 09/12/2026 nos sites oficiais, no plano mensal. Conversão: US$ 1 = R$ 5,30 e € 1 = R$ 6,15, mais
 * IOF de 3,5% da compra internacional no cartão. Revisar a cada trimestre (COMPARISON_DATE).
 */
export const COMPARISON_DATE = '09/12/2026';

export type Support = 'sim' | 'parcial' | 'não';

export interface ComparedTool {
  id: string;
  name: string;
  what: string;
  entryPrice: string;
  entryNote: string;
  billedBy: string;
  curve: 'Baixa' | 'Média' | 'Alta';
  curveNote: string;
  isGraao?: boolean;
}

export const COMPARED_TOOLS: ComparedTool[] = [
  {
    id: 'graao',
    name: 'graao',
    what: 'Plataforma completa da agência, com a sua marca',
    entryPrice: 'R$ 97',
    entryNote: 'por agência, em reais, no Pix ou no cartão',
    billedBy: 'Por agência',
    curve: 'Média',
    curveNote: 'Em português, com Academy, call diária e setups prontos',
    isGraao: true,
  },
  {
    id: 'ghl',
    name: 'GHL',
    what: 'CRM e marketing white label para agências',
    entryPrice: '≈ R$ 532',
    entryNote: 'US$ 97 com 3 subcontas, ou US$ 297 no plano Unlimited (≈ R$ 1.629)',
    billedBy: 'Por agência, em dólar, mais adicionais por subconta',
    curve: 'Alta',
    curveNote: 'Muito completo, com material e suporte em inglês',
  },
  {
    id: 'clickup',
    name: 'ClickUp',
    what: 'Gestão de tarefas e projetos',
    entryPrice: '≈ R$ 66',
    entryNote: 'por usuário (US$ 12 no Core)',
    billedBy: 'Por usuário, em dólar',
    curve: 'Média',
    curveNote: 'Flexível, mas pede tempo para montar a estrutura',
  },
  {
    id: 'manychat',
    name: 'ManyChat',
    what: 'Chatbot para Instagram, Messenger e WhatsApp',
    entryPrice: '≈ R$ 214',
    entryNote: 'por conta de cliente (US$ 39 no Pro, 2.500 contatos ativos)',
    billedBy: 'Por conta e por contatos ativos, em dólar',
    curve: 'Baixa',
    curveNote: 'Fluxos visuais simples, focados em conversa',
  },
  {
    id: 'n8n',
    name: 'n8n',
    what: 'Automação entre sistemas',
    entryPrice: '≈ R$ 153',
    entryNote: '€ 24 no Starter, 2.500 execuções por mês',
    billedBy: 'Por execução, em euro',
    curve: 'Alta',
    curveNote: 'Pede lógica de APIs e JSON; o gratuito exige servidor próprio',
  },
  {
    id: 'trello',
    name: 'Trello',
    what: 'Quadros de tarefas',
    entryPrice: '≈ R$ 33',
    entryNote: 'por usuário (US$ 6 no Standard)',
    billedBy: 'Por usuário, em dólar',
    curve: 'Baixa',
    curveNote: 'Aprende em uma tarde, mas faz só tarefas',
  },
];

/** Capacidades. A ordem dos valores segue COMPARED_TOOLS: graao, GHL, ClickUp, ManyChat, n8n, Trello. */
export const CAPABILITY_ROWS: { label: string; values: Support[]; note?: string }[] = [
  { label: 'Subcontas por cliente com a marca da agência', values: ['sim', 'sim', 'não', 'não', 'não', 'não'] },
  { label: 'CRM e pipeline de vendas', values: ['sim', 'sim', 'parcial', 'não', 'não', 'parcial'] },
  {
    label: 'WhatsApp, Instagram e e-mail numa caixa só',
    values: ['sim', 'sim', 'não', 'parcial', 'não', 'não'],
    note: 'No GHL, o WhatsApp é um adicional de US$ 10 por subconta. No ManyChat, a Meta cobra cada conversa de WhatsApp.',
  },
  { label: 'Automações visuais', values: ['sim', 'sim', 'parcial', 'parcial', 'sim', 'parcial'] },
  {
    label: 'Agentes de IA com base de conhecimento',
    values: ['sim', 'sim', 'parcial', 'sim', 'sim', 'não'],
    note: 'No GHL, o AI Employee custa de US$ 50 a US$ 97 por subconta. No graao, a IA usa a chave da OpenAI da agência, sem taxa nossa.',
  },
  { label: 'Sites, funis e formulários', values: ['sim', 'sim', 'parcial', 'não', 'não', 'não'] },
  { label: 'Agenda e página de agendamento', values: ['sim', 'sim', 'não', 'não', 'não', 'não'] },
  { label: 'Cobrança por Pix e cartão, faturas e contratos', values: ['sim', 'parcial', 'não', 'não', 'não', 'não'] },
  { label: 'Produção: demandas da equipe por etapa', values: ['sim', 'parcial', 'sim', 'não', 'não', 'sim'] },
  { label: 'Cursos, comunidades e área de membros', values: ['sim', 'sim', 'não', 'não', 'não', 'não'] },
  { label: 'Preço em reais, sem IOF nem variação do dólar', values: ['sim', 'não', 'não', 'não', 'não', 'não'] },
  { label: 'Comunidade, call diária e Academy em português', values: ['sim', 'não', 'não', 'não', 'não', 'não'] },
];

/** Cenário de custo mensal: agência com 3 pessoas e 10 clientes. */
export const COST_SCENARIO = {
  title: 'Agência com 3 pessoas e 10 clientes',
  rows: [
    {
      label: 'Juntando ferramentas',
      detail: 'ClickUp Core para 3 pessoas, ManyChat Pro em 10 clientes e n8n Starter',
      value: 2490,
    },
    {
      label: 'GHL Unlimited',
      detail: 'Plano de US$ 297 e WhatsApp em 10 subcontas',
      value: 2178,
    },
    {
      label: 'graao Growth',
      detail: 'Tudo isso e mais sites, cobrança e cursos, com a sua marca',
      value: 297,
      isGraao: true,
    },
  ],
};

export interface FAQItem {
  id: string;
  question: string;
  answer: string;
}

/** "3, 15 ou 50": o mesmo número nos três planos, para as respostas do FAQ. */
const acrossPlans = (value: (plan: AgencyPlan) => string) => {
  const values = AGENCY_PLANS.map(value);
  return `${values.slice(0, -1).join(', ')} ou ${values[values.length - 1]}`;
};
const largestPlan = AGENCY_PLANS[AGENCY_PLANS.length - 1];

export const FAQ_ITEMS: FAQItem[] = [
  {
    id: 'o-que-e',
    question: 'O que é a graao?',
    answer:
      'A graao é uma plataforma brasileira que reúne CRM, atendimento multicanal, vendas, automações, construtor de páginas e inteligência artificial em uma infraestrutura white label pensada para agências de marketing.',
  },
  {
    id: 'para-quem',
    question: 'Para quem a graao foi desenvolvida?',
    answer:
      'Foi desenvolvida para donos de agências de marketing, agências de tráfego pago, consultorias de automação, especialistas em IA, freelancers em estruturação de agência e empresas que atendem negócios locais ou digitais.',
  },
  {
    id: 'preciso-programar',
    question: 'Preciso saber programar para utilizar e revender?',
    answer:
      'Não. Toda a personalização de marca, criação de funis, automações visuais, agentes de IA e gestão de clientes é feita por interface visual sem necessidade de escrever código. Quando houver integrações avançadas, webhooks e APIs também ficam disponíveis.',
  },
  {
    id: 'propria-marca',
    question: 'Posso utilizar minha própria marca?',
    answer:
      'Sim. Você configura nome da agência, logotipo, paleta de cores e identidade da área de acesso, para que seus clientes enxerguem e utilizem a tecnologia sob a marca da sua agência.',
  },
  {
    id: 'proprio-dominio',
    question: 'Posso utilizar meu próprio domínio?',
    answer:
      'Sim, em todos os planos. Você aponta um endereço da agência, como app.suaagencia.com.br, e os seus clientes entram no graao por ele, com o seu logotipo na tela de entrada.',
  },
  {
    id: 'subcontas',
    question: 'Posso criar subcontas para meus clientes?',
    answer:
      'Sim. A arquitetura da graao opera com subcontas independentes: cada cliente atendido pela sua agência recebe um ambiente organizado para seus contatos, conversas, funis, agenda e agentes de IA.',
  },
  {
    id: 'cobrar-clientes',
    question: 'Posso cobrar meus clientes pela plataforma?',
    answer:
      'Sim. A proposta da graao é justamente permitir que sua agência defina sua estratégia comercial, monte pacotes combinando serviços e tecnologia e estabeleça quanto cobrar de cada cliente.',
  },
  {
    id: 'pagamentos',
    question: 'Como funcionam os pagamentos?',
    answer:
      'A plataforma oferece suporte a fluxos de cobrança adaptados ao mercado brasileiro, incluindo pagamentos por Pix e cartão, além da conexão com gateways nacionais compatíveis para faturamento recorrente ou avulso.',
  },
  {
    id: 'custos-adicionais',
    question: 'Tem custo além da mensalidade?',
    answer:
      `Só o que passar da cota do mês. Cada plano inclui, somando as subcontas, uma cota de e-mails, mensagens de WhatsApp, ações automáticas, buscas de prospecção e armazenamento, que está na tabela dos planos. O que passar sai da carteira da agência: ${brl(OVERAGE_PRICES.emails)} por mil e-mails, ${brl(OVERAGE_PRICES.whatsapp)} por mil mensagens, ${brl(OVERAGE_PRICES.actions)} por mil ações automáticas, ${brl(OVERAGE_PRICES.searches)} por busca, ${brl(OVERAGE_PRICES.storageGb)} por GB guardado e ${brl(OVERAGE_PRICES.contacts)} por mil contatos acima do limite, por mês. A IA usa a chave da OpenAI da própria agência, então você paga o consumo direto à OpenAI, sem taxa do graao. A partir do Growth, você repassa esses custos aos clientes com a sua margem.`,
  },
  {
    id: 'limite',
    question: 'O que acontece quando chego no limite?',
    answer:
      'Nada é desligado nem apagado. Quando a agência chega no limite de subcontas, usuários ou contatos do plano, o graao não deixa criar, convidar ou importar além dele e mostra o botão para mudar de plano. Tudo o que já existe continua funcionando: os sites, formulários, conversas e automações dos seus clientes seguem normalmente, e o contato que chega sozinho, por formulário, WhatsApp ou chat, sempre entra.',
  },
  {
    id: 'como-funciona-ia',
    question: 'Como funciona a inteligência artificial na graao?',
    answer:
      'Por meio do Agent Studio e das bases de conhecimento, você cria agentes treinados com as informações específicas de cada empresa (serviços, horários, regras e documentos) para atender, qualificar e acionar fluxos no CRM e na agenda.',
  },
  {
    id: 'whatsapp',
    question: 'Como funciona a integração com WhatsApp?',
    answer:
      'Cada subconta conecta o próprio número lendo um QR Code, sem aprovação da Meta e sem a tarifa por conversa da API oficial. As conversas do WhatsApp caem na caixa unificada junto com Instagram, Facebook, e-mail e chat do site, e os agentes de IA podem responder sozinhos. As mensagens enviadas entram na cota do mês do seu plano.',
  },
  {
    id: 'migrar',
    question: 'Posso migrar informações de outra plataforma?',
    answer:
      'Sim. Contatos entram por planilha (CSV), e quem vem do GHL traz o snapshot da agência com a extensão do Chrome: campos, automações, formulários e pipelines viram um setup pronto no graao.',
  },
  {
    id: 'suporte',
    question: 'Como funciona o suporte?',
    answer:
      'Em português, por gente do time do graao: grupo de suporte no WhatsApp, call diária de tira-dúvidas ao vivo, a comunidade de agências e a central de ajuda em doc.graao.com, com um passo a passo para cada ferramenta.',
  },
  {
    id: 'teste',
    question: 'Como funciona o teste grátis?',
    answer:
      `São 15 dias com o plano que você escolher, com todas as ferramentas dele liberadas. Você entra com a conta Google, confirma o celular pelo WhatsApp e cadastra o cartão: a primeira cobrança só sai no 15º dia. No teste valem os limites do plano e ${Math.round(TRIAL_QUOTA_SHARE * 100)}% da cota do mês, sem excedente. Cancele antes do 15º dia e não paga nada.`,
  },
  {
    id: 'comunidade',
    question: 'O que vem junto com a assinatura além da plataforma?',
    answer:
      'Em todos os planos: a comunidade de agências do graao, os setups de conta que outras agências compartilham, a call diária de tira-dúvidas ao vivo e a Academy, com cursos gratuitos para montar e vender a operação da agência.',
  },
  {
    id: 'cancelamento',
    question: 'Como funciona o cancelamento?',
    answer:
      'Sem multa e sem fidelidade. Você cancela quando quiser e continua usando até o fim do mês já pago. Se cancelar durante os 15 dias de teste, não paga nada.',
  },
  {
    id: 'dados-separados',
    question: 'Os dados das empresas clientes ficam separados?',
    answer:
      'Sim. Cada subconta mantém isolamento lógico dos dados de contatos, conversas, oportunidades e bases de conhecimento, garantindo que um cliente nunca visualize informações de outro cliente da sua carteira.',
  },
  {
    id: 'recursos-por-plano',
    question: 'Quais recursos estão disponíveis em cada plano?',
    answer:
      `Todas as ferramentas da subconta estão em todos os planos: CRM, caixa unificada, agenda, sites e funis, automações, agentes de IA, cobrança, cursos e Produção. O que muda é o tamanho da operação (${acrossPlans((plan) => formatCount(plan.limits.subaccounts))} subcontas; ${acrossPlans((plan) => formatCount(plan.limits.users))} usuários; ${acrossPlans((plan) => formatCount(plan.limits.contacts))} contatos), os apps desktop e de celular com a sua marca e o repasse com margem (a partir do Growth) e o modo SaaS para vender planos aos clientes (Agency Pro). Com mais de ${largestPlan.limits.subaccounts} clientes, o Enterprise é sob medida.`,
  },
];
