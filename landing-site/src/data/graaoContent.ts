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

export interface PricingScopeTier {
  id: string;
  name: string;
  audience: string;
  summary: string;
  whiteLabelLevel: string;
  subaccountsScope: string;
  aiAndMessaging: string;
  supportLevel: string;
  highlights: string[];
  ctaLabel: string;
}

export const PRICING_SCOPE_TIERS: PricingScopeTier[] = [
  {
    id: 'estrutura',
    name: 'Estrutura Inicial',
    audience: 'Para consultores e agências iniciando a oferta de plataforma própria',
    summary: 'Ideal para organizar a operação interna e implantar os primeiros clientes em ambiente estruturado.',
    whiteLabelLevel: 'Identidade visual da agência na interface',
    subaccountsScope: 'Pacote inicial de subcontas isoladas por cliente',
    aiAndMessaging: 'Consumo flexível conforme uso de mensagens e IA',
    supportLevel: 'Suporte brasileiro em português e base de conhecimento',
    highlights: [
      'CRM, funis comerciais e caixa de entrada unificada',
      'Construtor de sites, landing pages e formulários',
      'Workflows de automação e agenda integrada',
      'Ambientes separados por empresa cliente',
    ],
    ctaLabel: 'Consultar condições iniciais',
  },
  {
    id: 'escala',
    name: 'Agência em Escala',
    audience: 'Para agências que já comercializam recorrência e ampliam carteira',
    summary: 'Expande capacidade de subcontas, domínio próprio completo e recursos avançados de IA aplicada.',
    whiteLabelLevel: 'Domínio próprio, tela de login e marca integral',
    subaccountsScope: 'Capacidade ampliada com criação ágil de subcontas',
    aiAndMessaging: 'Agent Studio, bases de conhecimento e integrações',
    supportLevel: 'Atendimento prioritário em português + acompanhamento de implantação',
    highlights: [
      'Tudo da Estrutura Inicial + domínio personalizado da agência',
      'Padronização de modelos para implantação mais rápida',
      'Agentes de IA especializados por subconta e base própria',
      'Portal do cliente, cursos, comunidades e reputação',
    ],
    ctaLabel: 'Solicitar proposta para escala',
  },
  {
    id: 'enterprise',
    name: 'Operação Customizada',
    audience: 'Para redes, assessorias consolidadas e operações de alto volume',
    summary: 'Desenho comercial alinhado ao volume de subcontas, governança e necessidades de integração.',
    whiteLabelLevel: 'White label integral com governança de marca',
    subaccountsScope: 'Dimensionado sob medida para a carteira da operação',
    aiAndMessaging: 'Políticas e limites ajustados ao volume operacional',
    supportLevel: 'Canal dedicado de relacionamento e arquitetura',
    highlights: [
      'Arquitetura multi-unidade para redes ou grupos de agências',
      'Apoio estratégico na estruturação comercial da oferta',
      'Condições transparentes para alto volume de clientes',
      'Revisão técnica para integrações e migração assistida',
    ],
    ctaLabel: 'Conversar com especialista',
  },
];

export interface FAQItem {
  id: string;
  question: string;
  answer: string;
}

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
      'Sim, conforme as condições do plano contratado. Você aponta seu subdomínio ou domínio próprio (como app.suaagencia.com.br) para que o acesso à plataforma e à tela de login ocorra no seu endereço.',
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
    question: 'Existem custos adicionais?',
    answer:
      'Além da assinatura base da plataforma conforme o plano escolhido, recursos ligados a consumo variável — como volume de disparos de mensagens, telefonia ou uso intensivo de modelos de inteligência artificial — podem ter cobrança proporcional transparente conforme utilização.',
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
      'A plataforma contempla fluxos de conexão com WhatsApp respeitando os diferentes modelos disponíveis no mercado (API oficial via provedores compatíveis ou integrações suportadas), cada qual com suas regras, custos de mensageria e requisitos de aprovação pela Meta.',
  },
  {
    id: 'migrar',
    question: 'Posso migrar informações de outra plataforma?',
    answer:
      'Sim. Contatos, históricos básicos e listas podem ser importados via planilhas estruturadas (CSV) ou integrações, permitindo trazer sua base e estruturar os novos pipelines de forma organizada.',
  },
  {
    id: 'suporte',
    question: 'Como funciona o suporte?',
    answer:
      'O atendimento é realizado em português por equipe brasileira, combinado com documentação pública e materiais de orientação para apoiar a configuração da operação da agência.',
  },
  {
    id: 'cancelamento',
    question: 'Como funciona o cancelamento?',
    answer:
      'As condições de vigência, aviso prévio e cancelamento seguem os termos do plano contratado no momento da adesão, sem letras miúdas escondidas e com transparência sobre exportação dos dados cadastrados.',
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
      'Os recursos centrais de CRM, atendimento e automação compõem a base da plataforma, enquanto limites de subcontas, domínio white label completo e capacidades avançadas variam conforme a faixa contratada — consulte nossa equipe comercial para o detalhamento atualizado.',
  },
];
