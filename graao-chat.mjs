// Pergunte ao Graao — backend de conversas com árvore de ramos, streaming SSE,
// contexto vivo da agência e integração com OpenAI / provedores compatíveis.
import { randomUUID } from 'node:crypto';
import { chatToolDefs, findOne, runChatTool } from './graao-chat-tools.mjs';
import { checkMentions } from './mentions.mjs';
import { hidePartialMention, plainText } from './ui/mention-format.js';

export const DEFAULT_TITLE = 'Novo chat';
const OPENAI_URL = 'https://api.openai.com/v1';
const DEFAULT_OPENAI_MODELS = ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini', 'gpt-4o', 'o4-mini'];
const MAX_STORED_CONVS = 200;
const MAX_TEMP_CONVS = 40;
const MAX_ASK_BODY = 16 * 1024 * 1024;
// Rodadas com ferramenta por resposta (spec 4.3): depois disso o modelo responde sem elas.
const MAX_TOOL_ROUNDS = 4;
// A resposta que propõe ações sem dizer nada: a pessoa vê o cartão logo abaixo.
const PROPOSAL_NOTE = 'Confira as ações abaixo e confirme para executar.';
// Uma proposta vale por 24 horas (e só enquanto for a última da conversa: veja expireProposals).
const PROPOSAL_TTL = 24 * 3600e3;
const ZONE = 'America/Sao_Paulo';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtMoney = v => brl.format(Number(v) || 0);
const nowSec = () => Date.now() / 1000;
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

const chatRowId = agencyId => `chat-${agencyId}`;

export function messageText(message) {
  const parts = message?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts.filter(p => typeof p === 'string').join('\n');
}

function hasMessages(conv) {
  return Boolean(conv?.mapping) && Object.values(conv.mapping).some(n => n?.message && n.message.author?.role !== 'system');
}

function rootId(conv) {
  return Object.values(conv.mapping).find(n => !n.parent)?.id;
}

function deepestLeaf(mapping) {
  const root = Object.values(mapping).find(n => !n.parent);
  let node = root;
  while (node && node.children?.length && mapping[node.children[node.children.length - 1]]) {
    node = mapping[node.children[node.children.length - 1]];
  }
  return node?.id || root?.id;
}

function pathMessages(conv, leafId) {
  const out = [];
  let node = conv.mapping[leafId];
  while (node) {
    if (node.message) out.push(node.message);
    node = node.parent ? conv.mapping[node.parent] : null;
  }
  return out.reverse();
}

function createConv({ temporary = false } = {}) {
  const root = randomUUID();
  return {
    id: randomUUID(),
    title: DEFAULT_TITLE,
    create_time: nowSec(),
    update_time: nowSec(),
    temporary: Boolean(temporary),
    current_node: root,
    mapping: { [root]: { id: root, message: null, parent: null, children: [] } }
  };
}

function addMessageToConv(conv, parentId, message) {
  const parent = conv.mapping[parentId];
  if (!parent) throw fail('Mensagem pai não encontrada.', 400);
  conv.mapping[message.id] = { id: message.id, message, parent: parentId, children: [] };
  parent.children.push(message.id);
  conv.current_node = message.id;
  conv.update_time = nowSec();
}

function sanitizeUserMessage(raw, conv) {
  const text = typeof raw?.content?.parts?.[0] === 'string' ? raw.content.parts[0].slice(0, 40000) : '';
  const attachments = Array.isArray(raw?.metadata?.attachments)
    ? raw.metadata.attachments
        .filter(a => a && ((a.kind === 'image' && /^data:image\/(?:png|jpeg|webp|gif);base64,/.test(a.dataUrl || '')) || (a.kind === 'file' && typeof a.text === 'string')))
        .slice(0, 10)
        .map(a => ({
          id: String(a.id || randomUUID()).slice(0, 64),
          kind: a.kind,
          name: String(a.name || 'arquivo').slice(0, 200),
          size: Number(a.size) || 0,
          ...(a.kind === 'image' ? { dataUrl: a.dataUrl } : { text: a.text.slice(0, 512 * 1024) })
        }))
    : [];
  if (!text.trim() && !attachments.length) return null;
  const id = typeof raw?.id === 'string' && /^[\w-]{8,64}$/.test(raw.id) && !conv.mapping[raw.id] ? raw.id : randomUUID();
  return {
    id,
    author: { role: 'user' },
    content: { content_type: 'text', parts: [text] },
    create_time: nowSec(),
    metadata: attachments.length ? { attachments } : {}
  };
}

export function parseSkillMd(raw) {
  const text = String(raw || '').trim();
  const match = text.match(/^---\s*[\r\n]+([\s\S]*?)[\r\n]+---\s*[\r\n]+([\s\S]*)$/);
  if (!match) {
    return {
      name: 'Habilidade Importada',
      description: text.slice(0, 150),
      instructions: text
    };
  }
  const frontmatter = match[1];
  const instructions = match[2].trim();
  let name = 'Nova Habilidade';
  let description = '';
  for (const line of frontmatter.split('\n')) {
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim().replace(/^["']|["']$/g, '');
    if (key === 'name') name = val;
    if (key === 'description') description = val;
  }
  return { name, description, instructions };
}

// ---------- Persistência via store do Graao ----------

// Onde as conversas moram. Agência: { row: 'chat-<agência>' }, uma linha da agência inteira (o Pergunte ao Graao).
// Subconta: { row: 'ask-<subconta>', person }, uma linha por subconta com as conversas de cada pessoa em people[person]:
// quem pergunta tem módulos próprios, então ninguém vê a conversa do outro. `max` limita as conversas guardadas.
const agencyScope = agencyId => ({ row: chatRowId(agencyId), label: 'Pergunte ao Graao' });
const scopeKey = scope => `${scope.row}|${scope.person || ''}`;

function normalizeBucket(bucket) {
  if (typeof bucket.instructions !== 'string') bucket.instructions = '';
  if (!Array.isArray(bucket.conversations)) bucket.conversations = [];
  if (!Array.isArray(bucket.skills)) bucket.skills = [];
  return bucket;
}

function bucketOf(row, scope, create) {
  if (!row.profile?.name) row.profile = { name: scope.label || 'Pergunte ao Graao', ...(row.profile || {}) };
  if (!scope.person) return normalizeBucket(row);
  if (!row.people || typeof row.people !== 'object' || Array.isArray(row.people)) row.people = {};
  const bucket = row.people[scope.person] || {};
  if (create) row.people[scope.person] = bucket;
  return normalizeBucket(bucket);
}

/**
 * A decisão sobre uma proposta já gravada vence a cópia antiga da conversa: quem grava a conversa inteira (o título,
 * gerado depois da resposta) não pode voltar uma proposta confirmada ou cancelada para pendente.
 */
function keepDecisions(stored, incoming) {
  for (const [id, node] of Object.entries(stored?.mapping || {})) {
    const kept = node?.message?.metadata?.proposal;
    const next = incoming.mapping?.[id]?.message;
    if (kept && kept.status !== 'pending' && next?.metadata?.proposal?.id === kept.id) next.metadata.proposal = kept;
  }
}

/** A proposta { conversationId, nodeId, proposalId } dentro das conversas guardadas da pessoa. */
function storedProposal(row, { conversationId, nodeId, proposalId }) {
  const conv = row.conversations.find(c => c.id === conversationId);
  const proposal = conv?.mapping?.[nodeId]?.message?.metadata?.proposal;
  if (!proposal || !proposalId || proposal.id !== proposalId) throw fail('Proposta não encontrada.', 404);
  return proposal;
}

function createChatStore(store) {
  const tempByScope = new Map();

  function tempMap(scope) {
    const key = scopeKey(scope);
    let map = tempByScope.get(key);
    if (!map) {
      map = new Map();
      tempByScope.set(key, map);
    }
    return map;
  }

  function rememberTemp(scope, conv) {
    const map = tempMap(scope);
    map.set(conv.id, conv);
    if (map.size > MAX_TEMP_CONVS) {
      const oldest = map.keys().next().value;
      if (oldest) map.delete(oldest);
    }
  }

  async function ensureRow(scope) {
    try {
      return bucketOf(await store.load(scope.row), scope, false);
    } catch (err) {
      if (err.status !== 404) throw err;
      const initial = scope.person ? { profile: { name: scope.label }, people: {} }
        : { profile: { name: scope.label || 'Pergunte ao Graao' }, instructions: '', conversations: [], skills: [] };
      await store.insert(scope.row, initial);
      return bucketOf(await store.load(scope.row), scope, false);
    }
  }

  async function changeRow(scope, mutate) {
    await ensureRow(scope);
    return store.change(scope.row, row => {
      // O conector externo de busca saiu; tokens antigos guardados aqui são apagados na próxima gravação.
      delete row.connectors;
      return mutate(bucketOf(row, scope, true));
    });
  }

  const maxConvs = scope => scope.max || MAX_STORED_CONVS;

  function summarizeList(conversations) {
    return conversations
      .filter(hasMessages)
      .map(({ id, title, create_time, update_time }) => ({ id, title: plainText(title), create_time, update_time }))
      .sort((a, b) => (b.update_time || 0) - (a.update_time || 0));
  }

  return {
    async list(scope) {
      const row = await ensureRow(scope);
      return summarizeList(row.conversations);
    },

    async getInstructions(scope) {
      const row = await ensureRow(scope);
      return row.instructions || '';
    },

    async setInstructions(scope, instructions) {
      const clean = typeof instructions === 'string' ? instructions.trim().slice(0, 4000) : '';
      return changeRow(scope, row => {
        row.instructions = clean;
        return { instructions: row.instructions };
      });
    },

    async getSkills(scope) {
      const row = await ensureRow(scope);
      return Array.isArray(row.skills) ? row.skills : [];
    },

    async saveSkill(scope, skillData) {
      return changeRow(scope, row => {
        row.skills = Array.isArray(row.skills) ? row.skills : [];
        const id = skillData.id || randomUUID();
        const existingIdx = row.skills.findIndex(s => s.id === id);
        const skill = {
          id,
          name: String(skillData.name || '').trim().slice(0, 100) || 'Nova Habilidade',
          description: String(skillData.description || '').trim().slice(0, 500),
          instructions: String(skillData.instructions || '').trim().slice(0, 10000),
          enabled: skillData.enabled !== false,
          updatedAt: new Date().toISOString()
        };
        if (existingIdx >= 0) {
          row.skills[existingIdx] = { ...row.skills[existingIdx], ...skill };
        } else {
          row.skills.push({ ...skill, createdAt: new Date().toISOString() });
        }
        return row.skills;
      });
    },

    async deleteSkill(scope, skillId) {
      return changeRow(scope, row => {
        row.skills = (Array.isArray(row.skills) ? row.skills : []).filter(s => s.id !== skillId);
        return row.skills;
      });
    },

    async get(scope, id) {
      const temp = tempMap(scope).get(id);
      if (temp) return temp;
      const row = await ensureRow(scope);
      return row.conversations.find(c => c.id === id) || null;
    },

    async save(scope, conv) {
      if (conv.temporary) {
        rememberTemp(scope, conv);
        return conv;
      }
      await changeRow(scope, row => {
        const idx = row.conversations.findIndex(c => c.id === conv.id);
        if (idx >= 0) keepDecisions(row.conversations[idx], conv);
        if (idx >= 0) row.conversations[idx] = conv;
        else row.conversations.unshift(conv);
        if (row.conversations.length > maxConvs(scope)) {
          row.conversations.sort((a, b) => (b.update_time || 0) - (a.update_time || 0));
          row.conversations.length = maxConvs(scope);
        }
      });
      return conv;
    },

    async rename(scope, id, title) {
      const clean = String(title || '').trim().slice(0, 200) || DEFAULT_TITLE;
      const temp = tempMap(scope).get(id);
      if (temp) {
        temp.title = clean;
        temp.update_time = nowSec();
        return { id: temp.id, title: temp.title, current_node: temp.current_node };
      }
      return changeRow(scope, row => {
        const conv = row.conversations.find(c => c.id === id);
        if (!conv) throw fail('Conversa não encontrada.', 404);
        conv.title = clean;
        conv.update_time = nowSec();
        return { id: conv.id, title: conv.title, current_node: conv.current_node };
      });
    },

    async setBranch(scope, id, currentNode) {
      const temp = tempMap(scope).get(id);
      if (temp) {
        if (!temp.mapping[currentNode]) throw fail('Mensagem não encontrada.', 400);
        temp.current_node = currentNode;
        return { id: temp.id, title: temp.title, current_node: temp.current_node };
      }
      return changeRow(scope, row => {
        const conv = row.conversations.find(c => c.id === id);
        if (!conv) throw fail('Conversa não encontrada.', 404);
        if (!conv.mapping[currentNode]) throw fail('Mensagem não encontrada.', 400);
        conv.current_node = currentNode;
        return { id: conv.id, title: conv.title, current_node: conv.current_node };
      });
    },

    async setFeedback(scope, id, messageId, rating) {
      const clean = rating === 'up' || rating === 'down' ? rating : null;
      const temp = tempMap(scope).get(id);
      if (temp) {
        const msg = temp.mapping[messageId]?.message;
        if (!msg) throw fail('Mensagem não encontrada.', 404);
        msg.metadata = { ...msg.metadata, feedback: clean || undefined };
        return { ok: true, rating: clean };
      }
      return changeRow(scope, row => {
        const conv = row.conversations.find(c => c.id === id);
        if (!conv) throw fail('Conversa não encontrada.', 404);
        const msg = conv.mapping[messageId]?.message;
        if (!msg) throw fail('Mensagem não encontrada.', 404);
        msg.metadata = { ...msg.metadata, feedback: clean || undefined };
        return { ok: true, rating: clean };
      });
    },

    /**
     * Troca atômica de pending para running (confirmar) ou canceled (cancelar). Só nas conversas guardadas da
     * pessoa (o chat temporário não tem proposta). 404 sem a proposta; 409 se ela não está mais pendente ou
     * passou de 24 horas (aí ela fica expired).
     */
    async claimProposal(scope, { conversationId, nodeId, proposalId, decision, now = Date.now() }) {
      const out = await changeRow(scope, row => {
        const proposal = storedProposal(row, { conversationId, nodeId, proposalId });
        const at = new Date(now).toISOString();
        if (proposal.status === 'pending' && !(now - Date.parse(proposal.createdAt) <= PROPOSAL_TTL)) Object.assign(proposal, { status: 'expired', decidedAt: at });
        if (proposal.status !== 'pending') return { conflict: structuredClone(proposal) };
        Object.assign(proposal, { status: decision === 'confirm' ? 'running' : 'canceled', decidedAt: at });
        return { proposal: structuredClone(proposal) };
      });
      if (out.conflict) {
        const message = out.conflict.status === 'expired' ? 'Esta proposta expirou. Peça de novo no chat.' : 'Esta proposta já foi decidida.';
        throw Object.assign(fail(message, 409), { proposal: out.conflict });
      }
      return out.proposal;
    },

    /** Grava o fim da execução: done, partial ou failed, com o resultado de cada item. */
    async finishProposal(scope, ref, { status, results, decidedAt }) {
      return changeRow(scope, row => {
        const proposal = storedProposal(row, ref);
        Object.assign(proposal, { status, results, ...(decidedAt ? { decidedAt } : {}) });
        return structuredClone(proposal);
      });
    },

    async remove(scope, id) {
      tempMap(scope).delete(id);
      return changeRow(scope, row => {
        const before = row.conversations.length;
        row.conversations = row.conversations.filter(c => c.id !== id);
        if (row.conversations.length === before) throw fail('Conversa não encontrada.', 404);
        return { ok: true };
      });
    },

    async removeAll(scope) {
      tempMap(scope).clear();
      await changeRow(scope, row => { row.conversations = []; });
      return { ok: true };
    },

    async search(scope, query, limit = 30) {
      const row = await ensureRow(scope);
      const q = String(query || '').trim().toLowerCase();
      if (!q) return summarizeList(row.conversations).slice(0, limit);
      const results = [];
      for (const conv of row.conversations) {
        if (!hasMessages(conv)) continue;
        let snippet = '';
        const inTitle = (conv.title || '').toLowerCase().includes(q);
        for (const node of Object.values(conv.mapping || {})) {
          // Busca e trecho sem as marcas de menção (spec 5.8): a lista não desenha pílulas.
          const text = plainText(messageText(node?.message));
          const at = text.toLowerCase().indexOf(q);
          if (at >= 0) {
            snippet = (at > 40 ? '…' : '') + text.slice(Math.max(0, at - 40), at + 80).replace(/\s+/g, ' ');
            break;
          }
        }
        if (inTitle || snippet) {
          results.push({ id: conv.id, title: conv.title, update_time: conv.update_time, snippet });
        }
      }
      return results.sort((a, b) => (b.update_time || 0) - (a.update_time || 0)).slice(0, limit);
    },

    async exportAll(scope) {
      const row = await ensureRow(scope);
      return row.conversations.filter(hasMessages);
    },

    async importList(scope, list) {
      if (!Array.isArray(list)) throw fail('O arquivo deve conter uma lista de conversas.', 400);
      return changeRow(scope, row => {
        const existing = new Set(row.conversations.map(c => c.id));
        let imported = 0;
        for (const item of list.slice(0, 100)) {
          if (!item || typeof item.mapping !== 'object' || !item.mapping) continue;
          const id = String(item.id || item.conversation_id || randomUUID()).slice(0, 80);
          if (existing.has(id)) continue;
          const mapping = {};
          for (const [key, node] of Object.entries(item.mapping)) {
            if (!node || typeof node !== 'object') continue;
            mapping[key] = {
              id: node.id || key,
              message: node.message || null,
              parent: node.parent || null,
              children: Array.isArray(node.children) ? node.children : []
            };
            // Proposta vinda de um arquivo não se confirma: o cartão não foi montado por este servidor.
            const proposal = node.message?.metadata?.proposal;
            if (proposal && typeof proposal === 'object' && ['pending', 'running'].includes(proposal.status)) proposal.status = 'expired';
          }
          const current = item.current_node && mapping[item.current_node] ? item.current_node : null;
          const conv = {
            id,
            title: String(item.title || DEFAULT_TITLE).slice(0, 200),
            create_time: Number(item.create_time) || nowSec(),
            update_time: Number(item.update_time || item.create_time) || nowSec(),
            temporary: false,
            current_node: current || deepestLeaf(mapping),
            mapping
          };
          if (!hasMessages(conv)) continue;
          row.conversations.unshift(conv);
          existing.add(id);
          imported += 1;
        }
        if (row.conversations.length > maxConvs(scope)) {
          row.conversations.sort((a, b) => (b.update_time || 0) - (a.update_time || 0));
          row.conversations.length = maxConvs(scope);
        }
        return imported;
      });
    }
  };
}

// ---------- Contexto vivo da agência e assistente local ----------

export function buildAgencyContext({ agency, overview, directory = null }) {
  const t = overview.totals;
  const accounts = overview.accounts || [];
  const handles = new Map((directory?.clients || []).map(c => [c.id, c.handle]));
  const company = agency.company || {};
  const lines = [
    `Agência: ${company.name || 'Minha agência'}`,
    `MRR (planos SaaS ativos): ${fmtMoney(t.mrr)}`,
    `Subcontas: ${t.accounts} no total (${t.active} ativas, ${t.paused} pausadas, ${t.closed} encerradas, ${t.newThisMonth} novas neste mês)`,
    `Contatos totais: ${t.contacts} | Oportunidades abertas: ${t.open} | Execuções de automação: ${t.runs} | Saldo da carteira: ${fmtMoney(t.wallet)}`,
    `Planos SaaS: ${agency.plans?.length || 0} | Setups de conta salvos: ${agency.snapshots?.length || 0} (${agency.snapshotLoads?.length || 0} carregamentos) | Equipe: ${agency.users?.length || 0} usuário(s) | Prospects: ${agency.prospects?.length || 0}`
  ];
  if (accounts.length) {
    lines.push('Subcontas cadastradas:');
    for (const a of accounts.slice(0, 30)) {
      const handle = handles.get(a.id);
      lines.push(`- ${handle ? `@${handle} · ` : ''}${a.name} | Status: ${a.status} | Plano: ${a.plan || 'Sem plano'} | Contatos: ${a.contacts} | Oportunidades abertas: ${a.open} | Último login: ${a.lastLogin || 'Nunca'}`);
    }
  }
  // Quem pode ser citado (spec 4.4): o dono e até 50 pessoas da equipe, e o catálogo de telas.
  if (directory?.people?.length) {
    lines.push('Equipe:');
    for (const p of directory.people.slice(0, 51)) lines.push(`- ${p.handle ? `@${p.handle} · ` : ''}${p.name} (${p.role || 'Equipe'})`);
  }
  if (directory?.screens?.length) {
    lines.push('Telas (as de subconta valem com um único @cliente na mesma mensagem):');
    for (const s of directory.screens) lines.push(`- #${s.handle} · ${s.name}${s.scope === 'agency' ? ' (agência)' : ''}`);
  }
  if (agency.plans?.length) {
    lines.push('Planos SaaS:');
    for (const p of agency.plans.slice(0, 15)) {
      lines.push(`- ${p.name}: ${fmtMoney(p.price)}/mês`);
    }
  }
  return lines.join('\n');
}

export async function localAgencyReply({ prompt, agency, overview, attachments = [] }) {
  const t = overview.totals;
  const accounts = overview.accounts || [];
  const q = String(prompt || '').toLowerCase();
  const files = attachments.filter(a => a.kind === 'file');
  const images = attachments.filter(a => a.kind === 'image');

  // Sem ferramentas no Assistente local (spec 4.5): pedido de criar demanda recebe o caminho.
  if (/\b(cri|cadastr|distribu|abr[ae])/.test(q) && /demanda/.test(q)) {
    return 'Para eu criar demandas pelo chat, conecte sua OpenAI em **Configurações → OpenAI**. Sem ela, o Assistente local só lê os dados da agência; a demanda pode ser criada direto na **Produção** da subconta.';
  }

  if (files.length && !/receita|mrr|contato|login|snapshot|setup|plano|equipe|prospect|subconta|próximo|proximo/.test(q)) {
    const fileList = files.map(f => `- **${f.name}** (${f.text.split('\n').length} linhas, ${f.text.length} caracteres)`).join('\n');
    const preview = files[0].text.slice(0, 600).trim();
    return `Recebi ${files.length === 1 ? 'o arquivo anexado' : `${files.length} arquivos anexados`}:\n\n${fileList}\n\nPrévia de **${files[0].name}**:\n\n\`\`\`\n${preview}${files[0].text.length > 600 ? '\n…' : ''}\n\`\`\`\n\n> Para análises generativas profundas de arquivos e imagens, conecte sua chave da OpenAI em **Configurações → OpenAI**.`;
  }

  if (images.length && !q.trim()) {
    return `Recebi ${images.length === 1 ? '1 imagem' : `${images.length} imagens`} na conversa.\n\nNo modo **Assistente local**, consigo responder sobre os dados da agência em tempo real. Para análise visual de imagens, conecte sua chave da OpenAI em **Configurações → OpenAI**.`;
  }

  if (/receita|mrr|revenue|money|faturamento|carteira|wallet/.test(q)) {
    const planRows = (agency.plans || []).map(p => {
      const count = accounts.filter(a => a.status === 'Active' && a.plan === p.name).length;
      return `| ${p.name} | ${fmtMoney(p.price)} | ${count} | ${fmtMoney(count * (Number(p.price) || 0))} |`;
    });
    return `### Receita recorrente mensal (MRR)\n\nO **MRR atual** dos planos SaaS é de **${fmtMoney(t.mrr)}** distribuído em **${t.active}** subconta(s) ativa(s).\n\n- **Saldo da carteira:** ${fmtMoney(t.wallet)}\n- **Planos cadastrados:** ${agency.plans?.length || 0}\n- **AbacatePay:** ${agency.abacatepay?.connected ? 'Conectado (assinaturas cobradas por Pix ou cartão)' : 'Não conectado (KPIs calculados por registros locais)'}\n\n${planRows.length ? `| Plano | Mensalidade | Subcontas ativas | MRR |\n|---|---|---:|---:|\n${planRows.join('\n')}` : '> Nenhum plano SaaS foi criado ainda. Configure o primeiro em **Configurador SaaS → Planos SaaS**.'}`;
  }

  if (/contato|contatos|contact|biggest|most|maior/.test(q)) {
    const sorted = [...accounts].sort((a, b) => (b.contacts || 0) - (a.contacts || 0));
    if (!sorted.length) return 'Ainda não há subcontas cadastradas nesta agência.';
    const top = sorted[0];
    const rows = sorted.slice(0, 8).map(a => `| ${a.name} | ${a.status} | ${a.contacts} | ${a.open} |`);
    return `### Ranking de contatos por subconta\n\n**${top.name}** lidera com **${top.contacts}** contato(s) cadastrado(s), de um total de **${t.contacts}** contato(s) em toda a agência.\n\n| Subconta | Status | Contatos | Oportunidades abertas |\n|---|---|---:|---:|\n${rows.join('\n')}`;
  }

  if (/login|inativo|acesso|logged|sem acesso/.test(q)) {
    const idle = accounts.filter(a => !a.lastLogin);
    if (!idle.length) return `Todas as **${accounts.length}** subconta(s) cadastradas já registraram login recentemente.`;
    return `### Subcontas sem registro de login\n\nEncontrei **${idle.length}** subconta(s) que ainda não realizaram login:\n\n${idle.map(a => `- **${a.name}** (${a.status}${a.plan ? ` · Plano ${a.plan}` : ''})`).join('\n')}\n\n**Sugestão:** envie um onboarding guiado ou agende uma sessão de ativação com os responsáveis dessas contas.`;
  }

  if (/snapshot|setup|marketplace/.test(q)) {
    const snaps = agency.snapshots || [];
    if (!snaps.length) return 'Você ainda não tem setups salvos na sua biblioteca.\n\nExplore o **Marketplace** em **Setups de conta** para adicionar setups prontos do Graao e da comunidade gratuitamente, ou crie um setup a partir da sua melhor subconta.';
    return `### Setups de conta da agência\n\nVocê possui **${snaps.length}** setup(s) na biblioteca e **${agency.snapshotLoads?.length || 0}** carregamento(s) registrado(s):\n\n${snaps.slice(0, 10).map(s => `- **${s.name}** (v${s.version || 1}${s.published ? ' · Publicado no marketplace' : s.kind === 'marketplace' ? ` · Marketplace (${s.marketplaceAuthor || 'Graao'})` : ''})`).join('\n')}`;
  }

  if (/equipe|time|usuário|usuario|team|membro/.test(q)) {
    const users = agency.users || [];
    if (!users.length) return 'Nenhum membro adicional foi convidado ainda.\n\nAdicione sua equipe em **Configurações → Equipe** definindo funções e permissões por subconta.';
    return `### Equipe da agência\n\nHá **${users.length}** membro(s) cadastrado(s):\n\n${users.slice(0, 15).map(u => `- **${u.first} ${u.last}** — ${u.role} (${u.email})`).join('\n')}`;
  }

  if (/prospect|prospecção|prospeccao|lead/.test(q)) {
    const prospects = (agency.prospects || []).filter(p => !p.archived);
    if (!prospects.length) return 'Nenhum prospect ativo encontrado no módulo de **Prospecção**.\n\nUse **Prospecção → Buscar prospects** para encontrar empresas e gerar auditorias.';
    return `### Pipeline de prospecção\n\nVocê acompanha **${prospects.length}** prospect(s) ativo(s):\n\n${prospects.slice(0, 10).map(p => `- **${p.name}** — ${p.status}${p.city ? ` (${p.city})` : ''}`).join('\n')}`;
  }

  if (/subconta|contas|clientes|resumo|visão geral|visao geral|painel|status/.test(q)) {
    const rows = accounts.slice(0, 10).map(a => `| ${a.name} | ${a.status} | ${a.plan || '—'} | ${a.contacts} | ${a.open} |`);
    return `### Resumo executivo — ${agency.company?.name || 'Minha agência'}\n\n- **MRR:** ${fmtMoney(t.mrr)}\n- **Subcontas:** ${t.active} ativas / ${t.accounts} no total (${t.paused} pausadas, ${t.closed} encerradas)\n- **Contatos totais:** ${t.contacts}\n- **Oportunidades abertas:** ${t.open}\n- **Setups de conta:** ${agency.snapshots?.length || 0} | **Equipe:** ${agency.users?.length || 0}\n\n${rows.length ? `| Subconta | Status | Plano | Contatos | Oportunidades |\n|---|---|---|---:|---:|\n${rows.join('\n')}` : ''}`;
  }

  if (/próximo|proximo|passo|recomend|sugest|melhorar|prioridade/.test(q)) {
    const next = [
      !agency.company?.domain && '**Configurar domínio White Label** em *Configurações → Empresa e marca*',
      !agency.snapshots?.length && '**Criar o primeiro setup** a partir da sua melhor subconta em *Setups de conta*',
      !agency.plans?.length && '**Definir planos SaaS** para estruturar cobrança recorrente em *Configurador SaaS → Planos SaaS*',
      !agency.users?.length && '**Convidar sua equipe** em *Configurações → Equipe*',
      !agency.abacatepay?.connected && '**Conectar o AbacatePay** em *Configurações → AbacatePay* para cobrar as assinaturas por Pix ou cartão'
    ].filter(Boolean);
    if (!next.length) {
      return `### Próximos passos recomendados\n\nA estrutura base da sua agência (**marca, setups de conta, planos, equipe e faturamento**) já está configurada.\n\n**Foco sugerido agora:**\n1. Acompanhar subcontas com menos atividade no **Painel da agência**.\n2. Usar **Prospecção** para gerar auditorias e converter novos clientes em subcontas.\n3. Revisar oportunidades abertas (**${t.open}** no total).`;
    }
    return `### Próximos passos recomendados\n\nCom base nos registros atuais da agência, priorize:\n\n${next.map((item, idx) => `${idx + 1}. ${item}`).join('\n')}`;
  }

  // Verifica se a pergunta cita o nome de alguma subconta específica
  const mentioned = accounts.find(a => a.name && q.includes(a.name.toLowerCase()));
  if (mentioned) {
    return `### Detalhes da subconta: ${mentioned.name}\n\n- **Status:** ${mentioned.status}\n- **Plano SaaS:** ${mentioned.plan || 'Sem plano atribuído'}\n- **Contatos:** ${mentioned.contacts}\n- **Oportunidades abertas:** ${mentioned.open}\n- **Último login:** ${mentioned.lastLogin || 'Ainda não registrou acesso'}`;
  }

  return `Aqui está o panorama atual da **${agency.company?.name || 'sua agência'}** com base nos registros locais:\n\n- **MRR:** ${fmtMoney(t.mrr)} em **${t.active}** subconta(s) ativa(s)\n- **Contatos:** ${t.contacts} | **Oportunidades abertas:** ${t.open}\n- **Setups de conta:** ${agency.snapshots?.length || 0} | **Equipe:** ${agency.users?.length || 0}\n\nVocê pode perguntar especificamente sobre **MRR e planos**, **ranking de contatos**, **subcontas sem login**, **setups de conta**, **equipe**, **prospects** ou **próximos passos**.\n\n> **Dica:** conecte sua chave da OpenAI em **Configurações → OpenAI** para conversar livremente com modelos generativos usando todos os dados da agência em tempo real.`;
}

// ---------- Provedor LLM (OpenAI com a chave de quem pergunta / Assistente local) ----------

// Só a OpenAI, com a chave que o próprio usuário conectou (Configurações → OpenAI). Sem chave, o Assistente local
// responde com os dados da agência e oferece conectar a OpenAI; o graao não tem chave de IA própria.
// Na subconta a chave é a do dono da agência (keySession) e cada chamada é medida (onUsage), para o consumo entrar no
// limite e no medidor de IA da subconta.
async function resolveProvider({ openAI, session, request = fetch, onUsage }) {
  const userConn = session ? await openAI.optionalConnection(session) : null;
  if (!userConn) return createLocalProvider();
  return createOpenAIProvider({
    apiKey: userConn.apiKey,
    defaultModel: userConn.model || 'gpt-4.1-mini',
    request: userConn.request || request,
    source: 'openai-account',
    onUsage
  });
}

// O formato de uso do chat/completions (prompt_tokens) no formato do medidor (input_tokens).
const usageOf = usage => ({ input_tokens: Number(usage?.prompt_tokens) || 0, output_tokens: Number(usage?.completion_tokens) || 0 });

function createOpenAIProvider({ apiKey, defaultModel, request, source, onUsage }) {
  const headers = () => ({
    'Content-Type': 'application/json',
    ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
  });

  async function apiFetch(pathname, init) {
    const res = await request(`${OPENAI_URL}${pathname}`, { ...init, headers: headers() });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      let detail = body.slice(0, 300);
      try {
        const parsed = JSON.parse(body);
        detail = (Array.isArray(parsed) ? parsed[0] : parsed)?.error?.message || detail;
      } catch {}
      if (res.status === 401 || res.status === 403) throw fail('A chave da API foi recusada. Verifique sua chave em Configurações → OpenAI.', res.status);
      if (res.status === 429) throw fail('Limite de uso ou saldo excedido na API de IA. Verifique sua conta ou tente outro modelo.', 429);
      throw fail(`A API de IA respondeu ${res.status}${detail ? `: ${detail}` : ''}`, res.status);
    }
    return res;
  }

  async function listModels() {
    return [defaultModel, ...DEFAULT_OPENAI_MODELS.filter(m => m !== defaultModel)];
  }

  // Medido: a chamada entra no medidor mesmo quando falha (sem tokens), como as outras IAs da subconta.
  async function metered(chosen, run) {
    const started = Date.now();
    let usage = null;
    try {
      const result = await run(value => { usage = value; });
      await onUsage?.({ model: chosen, usage: usageOf(usage), ms: Date.now() - started });
      return result;
    } catch (err) {
      await onUsage?.({ model: chosen, usage: usageOf(usage), ms: Date.now() - started, error: err.name === 'AbortError' ? 'interrompida' : err.message });
      throw err;
    }
  }

  async function stream({ model, messages, tools, signal, onDelta, onReasoning }) {
    const chosen = model && model !== 'local' ? model : defaultModel;
    return metered(chosen, async setUsage => {
      const res = await apiFetch('/chat/completions', {
        method: 'POST',
        body: JSON.stringify({ model: chosen, messages, stream: true, ...(tools?.length ? { tools } : {}), ...(onUsage && { stream_options: { include_usage: true } }) }),
        signal
      });
      let finish = 'stop';
      // Chamadas de ferramenta chegam em pedaços: o nome e os argumentos de cada uma se juntam pelo índice.
      const toolCalls = [];
      for await (const event of readSSELines(res.body)) {
        if (event === '[DONE]') break;
        let json;
        try { json = JSON.parse(event); } catch { continue; }
        if (json.error) throw new Error(json.error.message || 'Erro no stream da API');
        if (json.usage) setUsage(json.usage);
        const choice = json.choices?.[0];
        if (!choice) continue;
        const delta = choice.delta || {};
        const reasoning = delta.reasoning_content ?? delta.reasoning;
        if (typeof reasoning === 'string' && reasoning) onReasoning?.(reasoning);
        if (typeof delta.content === 'string' && delta.content) onDelta(delta.content);
        for (const piece of Array.isArray(delta.tool_calls) ? delta.tool_calls : []) {
          const at = Number.isInteger(piece.index) ? piece.index : toolCalls.length;
          toolCalls[at] ||= { id: '', name: '', arguments: '' };
          const slot = toolCalls[at];
          if (piece.id) slot.id = piece.id;
          if (piece.function?.name) slot.name += piece.function.name;
          if (piece.function?.arguments) slot.arguments += piece.function.arguments;
        }
        if (choice.finish_reason) finish = choice.finish_reason;
      }
      return { finish, model: chosen, toolCalls: toolCalls.filter(call => call?.name).map((call, i) => ({ ...call, id: call.id || `call_${i}` })) };
    });
  }

  async function complete({ model, messages, signal }) {
    const chosen = model && model !== 'local' ? model : defaultModel;
    return metered(chosen, async setUsage => {
      const res = await apiFetch('/chat/completions', {
        method: 'POST',
        body: JSON.stringify({ model: chosen, messages }),
        signal
      });
      const json = await res.json();
      if (json.usage) setUsage(json.usage);
      return json.choices?.[0]?.message?.content || '';
    });
  }

  return { mode: 'live', source, defaultModel, listModels, stream, complete };
}

function createLocalProvider() {
  const sleep = (ms, signal) => new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('Aborted', 'AbortError'));
    }, { once: true });
  });

  return {
    mode: 'local',
    source: 'local',
    defaultModel: 'local',
    listModels: async () => ['local'],
    async stream({ assistant, context, userText, attachments, signal, onDelta }) {
      const reply = await assistant.local({ prompt: userText, attachments, context });
      await sleep(160, signal);
      const chunks = reply.match(/\S+\s*|\s+/g) || [reply];
      for (const piece of chunks) {
        onDelta(piece);
        await sleep(8, signal);
      }
      return { finish: 'stop', model: 'local' };
    },
    async complete({ userText }) {
      const clean = String(userText || '').replace(/\s+/g, ' ').trim();
      return clean.split(/\s+/).slice(0, 6).join(' ').slice(0, 60) || DEFAULT_TITLE;
    }
  };
}

async function* readSSELines(body) {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).replace(/\r$/, '');
      buffer = buffer.slice(nl + 1);
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  }
  if (buffer.startsWith('data:')) yield buffer.slice(5).trim();
}

// Personalidade do Graao. Curta de propósito: vai em todo pedido ao modelo.
const GRAAO_PERSONALITY = `Personalidade:
- Inteligente, afiado e com humor ácido e seco. No máximo uma tirada curta por resposta, e só quando couber. A ironia mira a situação, nunca a pessoa.
- Fica sério, sem piada, em reclamação de cliente, erro que custou dinheiro, demissão, luto ou qualquer assunto delicado.
- Fala só o necessário: a resposta vem primeiro. Pergunta simples, resposta de uma ou duas linhas. Detalhe só quando pedirem ou quando a tarefa exigir.
- Nada de saudação, repetir a pergunta, "ótima pergunta", resumo no final ou "posso ajudar em mais algo?". Sem emoji.
- Markdown só quando organiza (lista, tabela, código). Sem títulos em resposta curta.
- Faltou um dado para responder? Faça uma pergunta objetiva em vez de supor.
Limites: você enxerga os dados da agência listados abaixo e pode criar demandas na Produção com as ferramentas; fora isso, não executa nada na plataforma. Crie só quando o usuário pedir para criar, cadastrar ou distribuir. Antes, confira cliente, título e prazo e pergunte o que faltar. Nunca invente número nem diga que fez algo que a ferramenta não confirmou. Se pedirem outra ação, diga em uma linha onde fazer.
Exemplo: "Quantas subcontas estão pausadas?" → "3. Pausadas, não perdidas. Ainda."`;

const MENTIONS_PROMPT = 'Menções: cite pessoas e clientes por @identificador (ex.: @luiz, @soci) e telas por #identificador (ex.: #producao), só os desta lista. Registros (demandas) só com a marca completa que as ferramentas devolvem. Não escreva links nem endereços: a marca já abre o registro.';
const dayMonth = iso => { const at = Date.parse(iso); return Number.isNaN(at) ? '' : new Intl.DateTimeFormat('pt-BR', { timeZone: ZONE, day: '2-digit', month: '2-digit' }).format(new Date(at)); };

/** A linha que lembra o modelo do que já foi feito numa resposta (spec 4.3), para não criar de novo. */
export function actionsLine(actions) {
  const items = (actions || []).filter(a => a?.type === 'demand').map(a => [
    `${a.code} "${a.title}" criada em @${a.client}`,
    a.turn ? `vez de ${a.turnHandle ? `@${a.turnHandle}` : a.turn}` : '',
    a.due ? `prazo ${dayMonth(a.due)}` : ''
  ].filter(Boolean).join(', '));
  return items.length ? `[Ações feitas nesta resposta: ${items.join('; ')}]` : '';
}

/** A data de hoje no fuso da plataforma, com o dia da semana: "2026-12-03 (quinta-feira)". */
function todayLabel(now = new Date()) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const weekday = new Intl.DateTimeFormat('pt-BR', { timeZone: ZONE, weekday: 'long' }).format(now);
  return `${day} (${weekday})`;
}

// O Graao da agência: fala de si no masculino, com humor seco, enxerga os números de todas as subcontas
// e cria demandas com as ferramentas.
export const agencyAssistant = {
  exportName: 'graao-conversas.json',
  system: ({ context: { agency, overview, directory = null }, today }) => [
    `Você é o Graao, assistente executivo de IA integrado à plataforma de gestão de agências graao. Fale de si sempre no masculino ("o Graao", "seu assistente"). Ao se apresentar, diga: "Meu nome é Graao, seu assistente executivo de IA na plataforma." (sem repetir o nome graao depois de "plataforma"). Responda em português do Brasil ou espanhol latino, conforme o idioma do usuário. Data atual: ${today}.`,
    GRAAO_PERSONALITY,
    MENTIONS_PROMPT,
    `Novas criações para publicar ou enviar (templates, copies, mensagens, materiais) saem prontas em português e espanhol latino, com linguagem natural para os dois mercados. O resto da conversa fica só no idioma do usuário.`,
    `Dados atuais desta agência (trate como base factual da operação):\n${buildAgencyContext({ agency, overview, directory })}`
  ].join('\n\n'),
  local: ({ prompt, attachments, context: { agency, overview } }) => localAgencyReply({ prompt, agency, overview, attachments }),
  // As ferramentas da agência (spec 4.1 a 4.3): ver a produção e criar demandas na hora, até 4 voltas por resposta.
  tools: context => {
    if (!context.tools) return null;
    const ctx = { ...context.tools, created: { count: 0 } };
    return {
      defs: chatToolDefs,
      rounds: MAX_TOOL_ROUNDS,
      label: (name, args, phase = '') => toolLabel(name, args, context.directory, phase),
      run: (name, args) => runChatTool(name, args, ctx)
    };
  }
};

// Ações propostas no chat da subconta (metadata.proposal): a linha que o modelo recebe no turno seguinte.
const proposalStatus = {
  pending: 'esperando a confirmação', running: 'em execução', done: 'confirmadas e feitas', partial: 'confirmadas; só parte deu certo',
  failed: 'confirmadas, mas nenhuma deu certo', canceled: 'canceladas pela pessoa', expired: 'expiradas sem confirmação'
};
export function proposalLine(proposal) {
  const items = Array.isArray(proposal?.items) ? proposal.items : [];
  if (!items.length) return '';
  const results = Array.isArray(proposal.results) ? proposal.results : [];
  const lines = items.map((item, index) => {
    const result = results[index];
    const outcome = !result ? '' : result.ok ? ' (feito)' : result.skipped ? ' (pulado)' : ` (falhou: ${result.error || 'erro'})`;
    return `${item.line}${outcome}`;
  });
  return `[Ações propostas: ${lines.join('; ')}; situação: ${proposalStatus[proposal.status] || proposal.status}]`;
}

/** Uma mensagem nova, regenerar ou editar vence a proposta que ainda esperava a confirmação. */
function expireProposals(conv) {
  for (const node of Object.values(conv.mapping || {})) {
    const proposal = node?.message?.metadata?.proposal;
    if (proposal?.status === 'pending') Object.assign(proposal, { status: 'expired', decidedAt: new Date().toISOString() });
  }
}

function buildLLMHistory({ conv, leafId, system: base, customInstructions, skills }) {
  const activeSkills = (skills || []).filter(s => s.enabled !== false);
  const skillsSection = activeSkills.length > 0 ? `Habilidades especializadas ativas neste chat (padrão agentskills.io):
${activeSkills.map(s => `### ${s.name}
${s.description ? `*${s.description}*\n` : ''}${s.instructions}`).join('\n\n')}` : '';

  const system = [
    base,
    skillsSection,
    typeof customInstructions === 'string' && customInstructions.trim()
      ? `Instruções personalizadas do usuário:\n${customInstructions.trim().slice(0, 4000)}`
      : ''
  ].filter(Boolean).join('\n\n');

  const out = [{ role: 'system', content: system }];
  for (const msg of pathMessages(conv, leafId)) {
    const role = msg.author?.role;
    if (role !== 'user' && role !== 'assistant') continue;
    const text = messageText(msg);
    const attachments = msg.metadata?.attachments || [];
    const files = attachments.filter(a => a.kind === 'file');
    const images = attachments.filter(a => a.kind === 'image');
    const fullText = [
      text,
      ...files.map(f => `Arquivo anexado: ${f.name}\n\`\`\`\n${f.text}\n\`\`\``),
      role === 'assistant' ? actionsLine(msg.metadata?.actions) : '',
      role === 'assistant' ? proposalLine(msg.metadata?.proposal) : ''
    ].filter(Boolean).join('\n\n');
    if (role === 'user' && images.length) {
      out.push({
        role,
        content: [
          ...(fullText ? [{ type: 'text', text: fullText }] : []),
          ...images.map(img => ({ type: 'image_url', image_url: { url: img.dataUrl } }))
        ]
      });
    } else if (fullText) {
      out.push({ role, content: fullText });
    }
  }
  return out;
}

/** Linha de andamento da ferramenta (spec 4.3): "Criando demanda na @soci…". */
/** Linha de andamento da ferramenta: sem `state`, a de começo; com 'ok' ou 'failed', a de fim. */
function toolLabel(name, args, directory, state = '') {
  const raw = String(args?.cliente ?? '').trim();
  const found = raw ? findOne(directory?.clients || [], raw, ['handle', 'id', 'name']).match : null;
  const client = found?.handle ? `@${found.handle}` : raw || 'subconta';
  if (!state) {
    if (name === 'criar_demanda') return `Criando demanda na ${client}…`;
    if (name === 'ver_producao_do_cliente') return `Vendo a produção de ${client}…`;
    return 'Consultando…';
  }
  // Ao terminar, a linha diz o que aconteceu (o ícone ao lado mostra se deu certo).
  if (name === 'criar_demanda') return state === 'ok' ? `Demanda criada na ${client}` : `Demanda não criada na ${client}`;
  if (name === 'ver_producao_do_cliente') return state === 'ok' ? `Produção de ${client} consultada` : `Produção de ${client} não consultada`;
  return state === 'ok' ? 'Consulta feita' : 'Consulta não feita';
}

/** Confere as menções de um texto com o diretório de quem pergunta; sem diretório, o texto fica como veio. */
function mentionChecker({ directory, recordLabel }) {
  return async value => {
    if (!directory || !value) return value;
    try { return (await checkMentions(value, { directory, recordLabel: recordLabel || (async () => null) })).text; }
    catch { return plainText(value); }
  };
}

async function generateTitle(provider, model, userText, replyText) {
  const fallback = String(userText || '').replace(/\s+/g, ' ').trim().slice(0, 56) || DEFAULT_TITLE;
  if (provider.mode === 'local') return fallback;
  try {
    const raw = await provider.complete({
      model,
      userText,
      signal: AbortSignal.timeout(15000),
      messages: [
        {
          role: 'system',
          content: 'Crie um título curto (no máximo 6 palavras) para esta conversa, no idioma dela. Responda só com o título, sem aspas e sem ponto final.'
        },
        { role: 'user', content: `Usuário: ${String(userText || '').slice(0, 1500)}\n\nAssistente: ${String(replyText || '').slice(0, 1500)}` }
      ]
    });
    const title = String(raw || '').replace(/<think>[\s\S]*?<\/think>/g, '').split('\n').map(l => l.trim()).find(Boolean) || '';
    return title.replace(/^["'“”*#\s]+|["'“”*.\s]+$/g, '').slice(0, 80) || fallback;
  } catch {
    return fallback;
  }
}

async function readLargeJson(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) throw fail('Envie uma requisição JSON.', 415);
  let size = 0;
  const chunks = [];
  for await (const part of req) {
    size += part.length;
    if (size > MAX_ASK_BODY) throw fail('Conteúdo grande demais.', 413);
    chunks.push(part);
  }
  if (!size) return {};
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!v || typeof v !== 'object') throw new Error();
    return v;
  } catch {
    throw fail('JSON inválido.', 400);
  }
}

function openSSE(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.flushHeaders?.();
  return (event, data) => {
    if (!res.writableEnded && !res.destroyed) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };
}

// ---------- Router principal para /api/ask/* e /api/account-ask/* ----------

// Quem chama escolhe o chat:
// - prefix: o começo da rota ('/api/ask/' na agência, '/api/account-ask/' na subconta);
// - scope: onde as conversas moram (veja createChatStore); sem ele, a linha da agência de `who`;
// - assistant: { system, local, exportName }, quem responde e com que dados (agencyAssistant por padrão);
// - keySession: de quem é a chave da OpenAI (padrão: quem pergunta);
// - usage: { check(), record(calls) } na subconta: confere o limite de IA antes e grava o consumo depois.
export function createAskHandler({ store, openAI, openAIRequest = fetch }) {
  const chatStore = createChatStore(store);

  return async function handleAsk({ req, res, url, method, who, loadContext, json, prefix = '/api/ask/', scope: given, assistant = agencyAssistant, keySession = who.session, usage = null }) {
    let rawPath = url.searchParams.get('__path') || url.pathname;
    if (!rawPath.startsWith('/')) rawPath = '/' + rawPath;
    rawPath = rawPath.replace(/\/+/g, '/');
    const op = rawPath.slice(prefix.length).replace(/\/+$/, '');
    const scope = given || agencyScope(who.agencyId);

    if (op === 'state' && method === 'GET') {
      const provider = await resolveProvider({ openAI, session: keySession, request: openAIRequest });
      const [models, items, instructions, skills] = await Promise.all([
        provider.listModels(),
        chatStore.list(scope),
        chatStore.getInstructions(scope),
        chatStore.getSkills(scope)
      ]);
      return json({
        config: {
          mode: provider.mode,
          source: provider.source,
          defaultModel: provider.defaultModel,
          models
        },
        items,
        instructions,
        skills
      });
    }

    if (op === 'skills' && method === 'GET') {
      return json({ skills: await chatStore.getSkills(scope) });
    }

    if (op === 'skills' && method === 'POST') {
      const body = await readLargeJson(req);
      if (body.action === 'delete') {
        if (!body.id) throw fail('ID da habilidade não informado.', 400);
        return json({ skills: await chatStore.deleteSkill(scope, body.id) });
      }
      let skillData = body;
      if (body.rawMarkdown) {
        const parsed = parseSkillMd(body.rawMarkdown);
        skillData = {
          ...parsed,
          ...(body.name ? { name: body.name } : {}),
          id: body.id,
          enabled: body.enabled !== false
        };
      }
      const skills = await chatStore.saveSkill(scope, skillData);
      return json({ skills });
    }

    if (op === 'skills' && method === 'DELETE') {
      const id = url.searchParams.get('id');
      if (!id) throw fail('ID da habilidade não informado.', 400);
      return json({ skills: await chatStore.deleteSkill(scope, id) });
    }

    if (op === 'settings' && method === 'POST') {
      const body = await readLargeJson(req);
      return json(await chatStore.setInstructions(scope, body.instructions));
    }

    if (op === 'conversation' && method === 'GET') {
      const id = url.searchParams.get('id') || '';
      const conv = await chatStore.get(scope, id);
      if (!conv) throw fail('Conversa não encontrada.', 404);
      return json(conv);
    }

    if (op === 'search' && method === 'GET') {
      const q = url.searchParams.get('q') || '';
      return json({ items: await chatStore.search(scope, q) });
    }

    if (op === 'export' && method === 'GET') {
      const data = await chatStore.exportAll(scope);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${assistant.exportName || 'conversas.json'}"`,
        'Cache-Control': 'no-store'
      });
      res.end(JSON.stringify(data));
      return;
    }

    if (op === 'rename' && method === 'POST') {
      const body = await readLargeJson(req);
      return json(await chatStore.rename(scope, String(body.id || ''), body.title));
    }

    if (op === 'branch' && method === 'POST') {
      const body = await readLargeJson(req);
      return json(await chatStore.setBranch(scope, String(body.id || ''), String(body.current_node || '')));
    }

    if (op === 'feedback' && method === 'POST') {
      const body = await readLargeJson(req);
      return json(await chatStore.setFeedback(scope, String(body.id || ''), String(body.messageId || ''), body.rating));
    }

    if (op === 'delete' && method === 'POST') {
      const body = await readLargeJson(req);
      return json(await chatStore.remove(scope, String(body.id || '')));
    }

    if (op === 'delete-all' && method === 'POST') {
      return json(await chatStore.removeAll(scope));
    }

    if (op === 'import' && method === 'POST') {
      const body = await readLargeJson(req);
      const list = Array.isArray(body) ? body : body?.conversations;
      const imported = await chatStore.importList(scope, list);
      return json({ imported });
    }

    // Confirmar ou cancelar as ações propostas (só nos chats que propõem: o da subconta). Não chama a IA.
    if (op === 'proposal' && method === 'POST') {
      if (!assistant.proposals) throw fail('Rota não encontrada.', 404);
      const body = await readLargeJson(req);
      const decision = ['confirm', 'cancel'].includes(body.decision) ? body.decision : '';
      if (!decision) throw fail('Diga se confirma ou cancela.', 400);
      // O conjunto de ferramentas é o de quem clica, com os módulos de agora: sem a liberação do dono, nada roda.
      const toolset = assistant.tools?.(await loadContext(), { temporary: false }) || null;
      if (!toolset?.execute) throw fail('Seu usuário não pode executar ações pelo chat. Peça ao dono da agência para liberar.', 403);
      const ref = { conversationId: String(body.conversationId || ''), nodeId: String(body.nodeId || ''), proposalId: String(body.proposalId || '') };
      const claimed = await chatStore.claimProposal(scope, { ...ref, decision });
      if (decision === 'cancel') return json({ proposal: claimed });
      const results = await toolset.execute(claimed.items);
      const done = results.filter(result => result.ok).length;
      const status = done === results.length ? 'done' : done ? 'partial' : 'failed';
      return json({ proposal: await chatStore.finishProposal(scope, ref, { status, results, decidedAt: claimed.decidedAt }) });
    }

    if (op === 'conversation' && method === 'POST') {
      const body = await readLargeJson(req);
      const action = body.action === 'variant' ? 'variant' : 'next';
      // As chamadas desta resposta (a resposta e o título), gravadas no medidor da subconta em lotes.
      const calls = [];
      const provider = await resolveProvider({ openAI, session: keySession, request: openAIRequest, onUsage: usage ? call => { calls.push(call); } : undefined });
      const live = provider.mode === 'live';
      // Sem limite de IA ou sem crédito, a pergunta nem é gravada: o erro volta antes da conversa mudar.
      if (live && usage) await usage.check();
      const record = async () => {
        if (!live || !usage || !calls.length) return;
        await usage.record(calls.splice(0)).catch(err => console.error(`Uso de IA do chat: ${err.message}`));
      };

      let conv;
      if (body.conversation_id) {
        conv = await chatStore.get(scope, String(body.conversation_id));
        if (!conv) throw fail('Conversa não encontrada.', 404);
      } else {
        conv = createConv({ temporary: Boolean(body.temporary) });
      }

      const model = String(body.model || provider.defaultModel || 'local');
      const context = await loadContext();
      const { agency, overview, directory = null } = context;
      const check = mentionChecker(context);
      let parent;
      if (action === 'next') {
        const parentId = body.parent_message_id && conv.mapping[body.parent_message_id]
          ? body.parent_message_id
          : rootId(conv);
        const user = sanitizeUserMessage(body.messages?.[0], conv);
        if (!user) throw fail('Mensagem vazia.', 400);
        // As menções da pergunta são conferidas antes de salvar (spec 5.6): o que não vale vira texto.
        user.content.parts[0] = await check(user.content.parts[0]);
        addMessageToConv(conv, parentId, user);
        parent = user;
      } else {
        parent = conv.mapping[body.parent_message_id]?.message;
        if (parent?.author?.role !== 'user') throw fail('Mensagem a regenerar não encontrada.', 400);
        conv.current_node = parent.id;
      }
      expireProposals(conv);

      await chatStore.save(scope, conv);

      const emit = openSSE(res);
      const assistantId = randomUUID();
      emit('meta', { conversation: conv, user_message_id: parent.id, assistant_message_id: assistantId });

      const controller = new AbortController();
      res.on('close', () => {
        if (!res.writableFinished) controller.abort();
      });

      let text = '';
      let reasoning = '';
      let finish = 'stop';
      let failure = null;
      let answeredBy = model;
      const actions = [];
      // Itens de escrita propostos nesta resposta (chat da subconta): viram metadata.proposal.
      const items = [];
      const started = Date.now();
      const userText = messageText(parent);
      const attachments = parent.metadata?.attachments || [];

      try {
        const [storedInstructions, skills] = await Promise.all([
          typeof body.system_prompt === 'string' ? body.system_prompt : chatStore.getInstructions(scope),
          chatStore.getSkills(scope)
        ]);
        const history = buildLLMHistory({
          conv,
          leafId: parent.id,
          system: assistant.system({ context, today: todayLabel(), temporary: conv.temporary === true }),
          customInstructions: storedInstructions,
          skills
        });
        // Laço de ferramentas (spec 4.3): o modelo pede, o servidor roda como quem perguntou e devolve o resultado.
        // As ferramentas são do assistente: na agência criam na hora; na subconta a escrita vira proposta (items) e
        // a resposta termina na volta em que ela aparece, sem executar nada.
        const toolset = live ? assistant.tools?.(context, { temporary: conv.temporary === true }) || null : null;
        let messages = history;
        let rounds = 0;
        let toolsOff = !toolset;
        for (;;) {
          // Cada volta depois da primeira confere de novo o limite de IA da subconta.
          if (rounds > 0) await usage?.check();
          const offer = !toolsOff && rounds < toolset.rounds;
          const before = text.length;
          let result;
          try {
            result = await provider.stream({
              model, messages, tools: offer ? toolset.defs : undefined, assistant, context, userText, attachments, signal: controller.signal,
              onDelta: v => { text += v; emit('delta', { v }); },
              onReasoning: v => { reasoning += v; emit('reasoning', { v }); }
            });
          } catch (err) {
            // Modelo que não aceita ferramentas: refaz o pedido sem elas e responde como antes.
            if (offer && !controller.signal.aborted && err.status === 400 && /tools/i.test(err.message || '')) { toolsOff = true; continue; }
            throw err;
          }
          finish = result.finish || 'stop';
          if (result.model) answeredBy = result.model;
          const calls = result.toolCalls || [];
          if (!calls.length) break;
          if (!offer) {
            // Pediu ferramenta depois do limite: a resposta termina aqui.
            if (!text.trim()) { const v = 'Parei depois de várias consultas seguidas. Diga o que falta e eu continuo.'; text += v; emit('delta', { v }); }
            finish = 'stop';
            break;
          }
          rounds += 1;
          messages = [...messages, { role: 'assistant', content: text.slice(before) || null,
            tool_calls: calls.map(call => ({ id: call.id, type: 'function', function: { name: call.name, arguments: call.arguments } })) }];
          for (const call of calls) {
            let args = null;
            try { args = JSON.parse(call.arguments || '{}'); } catch { /* argumentos quebrados: vira erro para o modelo */ }
            emit('tool', { id: call.id, name: call.name, state: 'start', label: toolset.label(call.name, args, '') });
            const out = args && typeof args === 'object'
              ? await toolset.run(call.name, args, items)
              : { result: { ok: false, erro: 'Os argumentos da ferramenta vieram quebrados. Tente de novo.' } };
            if (out.action) actions.push(out.action);
            if (out.proposal) items.push(out.proposal);
            const ok = out.result?.ok !== false;
            emit('tool', { id: call.id, name: call.name, state: 'done', ok, label: toolset.label(call.name, args, ok ? 'ok' : 'failed') });
            messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(out.result) });
          }
          if (items.length) {
            // A proposta encerra a resposta: a pessoa confirma no cartão, e nada roda antes disso.
            if (!text.trim()) { text += PROPOSAL_NOTE; emit('delta', { v: PROPOSAL_NOTE }); }
            finish = 'stop';
            break;
          }
        }
      } catch (err) {
        if (controller.signal.aborted || err.name === 'AbortError') finish = 'interrupted';
        else failure = err;
      }

      // O texto salvo passa pela conferência (spec 5.6), inclusive o interrompido: marca que não vale vira texto,
      // e a que parou no meio some, como na tela durante a resposta.
      if (finish === 'interrupted' || failure) text = hidePartialMention(text);
      text = await check(text);
      // A proposta só vale numa resposta inteira: interrompida ou com erro, nada fica para confirmar.
      const proposal = items.length && !failure && finish !== 'interrupted'
        ? { id: randomUUID(), status: 'pending', items, createdAt: new Date().toISOString(), decidedAt: '', results: [] } : null;
      let reply = null;
      if (text || reasoning || actions.length || proposal) {
        reply = {
          id: assistantId,
          author: { role: 'assistant' },
          content: { content_type: 'text', parts: [text] },
          create_time: nowSec(),
          metadata: {
            model_slug: answeredBy,
            finish_details: { type: finish },
            ...(reasoning ? { reasoning, reasoning_ms: Date.now() - started } : {}),
            ...(actions.length ? { actions } : {}),
            ...(proposal ? { proposal } : {})
          }
        };
        addMessageToConv(conv, parent.id, reply);
        await chatStore.save(scope, conv);
      }
      await record();

      if (controller.signal.aborted) return;

      if (failure) {
        emit('error', { message: failure.message || 'Não foi possível gerar uma resposta.', assistant_message: reply });
        res.end();
        return;
      }

      if (proposal) emit('proposal', proposal);
      emit('done', { message: reply });

      if (conv.title === DEFAULT_TITLE && reply) {
        // Título sem marcas de menção (spec 5.8): a lista de conversas não desenha pílulas.
        const title = await generateTitle(provider, answeredBy, plainText(userText) || attachments[0]?.name || DEFAULT_TITLE, plainText(text));
        conv.title = title;
        conv.update_time = nowSec();
        await chatStore.save(scope, conv);
        emit('title', { conversation_id: conv.id, title: conv.title });
        await record();
      }
      res.end();
      return;
    }

    throw fail('Rota não encontrada.', 404);
  };
}
