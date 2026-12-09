// Pergunte ao <subconta>: as ferramentas que a IA usa no chat da subconta, para quem o dono da agência liberou
// (askAct). Duas fontes: o catálogo do MCP (mcp-tools.mjs), sem exclusões, e a Produção (graao-chat-tools.mjs);
// entra só o que os módulos da pessoa abrem. Leitura roda na hora, com o que a pessoa vê, e contatos chegam sem
// e-mail, telefone e observações. Escrita nunca roda aqui: vira um item de proposta, com a linha do cartão montada
// pelo servidor. Só execute(), chamado pela confirmação da própria pessoa, roda os itens.
import { hasModule } from './authorization.mjs';
import { accountProductionTools, clientOf, demandReport, failureOf, prepareProductionWrite, readProduction, ToolError } from './graao-chat-tools.mjs';
import { checkArguments, mcpTools } from './mcp-tools.mjs';

export const ACCOUNT_TOOL_ROUNDS = 6;
export const PROPOSAL_ITEMS = 10;
const READ_LIMIT = 6000;
const REF = /^\$(\d+)$/;
const HIDDEN = new Set(['email', 'phone', 'notes']);
const CONFIRM = 'Nada muda até a pessoa confirmar no cartão: não diga que fez.';
const productionTitles = {
  ver_producao: 'Ver a Produção', ver_demandas: 'Listar demandas', criar_demanda: 'Criar demanda',
  mover_demanda: 'Mover demanda', comentar_demanda: 'Comentar demanda', alterar_demanda: 'Alterar demanda'
};
const createdKind = { contact: 'um contato criado', task: 'uma tarefa criada', opportunity: 'uma oportunidade criada', appointment: 'um compromisso criado', post: 'um post criado', demand: 'uma demanda criada' };
const targets = [['contactId', 'contact'], ['taskId', 'task'], ['opportunityId', 'opportunity'], ['appointmentId', 'appointment'], ['postId', 'post'], ['workflowId', 'workflow']];

// Nenhuma exclusão pelo chat: é o caso mais caro de errar, e a tela continua fazendo.
const erases = name => /delete|remove|excluir|apagar/i.test(name);
const registry = new Map([
  ...mcpTools.filter(tool => !erases(tool.name)).map(tool => [tool.name, {
    module: tool.module, access: tool.access, title: tool.title, tool,
    def: { type: 'function', function: { name: tool.name, description: tool.access === 'read' ? tool.description : `${tool.description} ${CONFIRM}`, parameters: tool.inputSchema } }
  }]),
  ...accountProductionTools.filter(({ function: f }) => !erases(f.name)).map(({ module, access, ...def }) => [def.function.name, {
    module, access, title: productionTitles[def.function.name] || def.function.name, production: true, def
  }])
]);

/** O tipo que um campo de referência espera: `demanda` (Produção) ou `demand` (conteúdo) numa demanda, `<tipo>Id` no resto. */
const refKind = key => (key === 'demanda' || key === 'demand' ? 'demand' : /^[a-z]+Id$/.test(key) ? key.slice(0, -2) : '');
const plainArgs = value => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});

/** Contatos para a IA: sem e-mail, telefone e observações, em qualquer ponto do resultado. */
function hideContacts(value, key = '') {
  if (Array.isArray(value)) return value.map(item => hideContacts(item, key));
  if (!value || typeof value !== 'object') return value;
  const contact = key === 'contact' || key === 'contacts';
  return Object.fromEntries(Object.entries(value).filter(([name]) => !(contact && HIDDEN.has(name))).map(([name, inner]) => [name, hideContacts(inner, name)]));
}

/** Leitura grande demais: tira itens do fim da maior lista até caber, para o modelo seguir recebendo JSON inteiro. */
function fit(result) {
  if (JSON.stringify(result).length <= READ_LIMIT) return result;
  const out = { ...result, aviso: 'Resultado cortado: peça menos itens (limit), use um filtro ou a próxima página.' };
  const lists = Object.keys(out).filter(key => Array.isArray(out[key]));
  for (const key of lists) out[key] = [...out[key]];
  while (JSON.stringify(out).length > READ_LIMIT) {
    const key = lists.filter(name => out[name].length).sort((a, b) => JSON.stringify(out[b]).length - JSON.stringify(out[a]).length)[0];
    if (!key) return { ok: result.ok !== false, aviso: out.aviso, parcial: JSON.stringify(result).slice(0, READ_LIMIT / 2) };
    out[key].pop();
  }
  return out;
}

/**
 * O conjunto de ferramentas do chat da subconta, ou null para quem não pode agir pelo chat (sem askAct).
 * `who`: o acesso da pessoa na subconta (requireWorkspaceAccess), com `act`. `loadView()`: o estado que ela vê
 * (workspaceView). `runCommand(command)` → { id, state }: um comando como a própria pessoa, pelo caminho das telas.
 */
export function accountToolset({ who, agency, workspace, loadView, runCommand }) {
  if (!who?.act) return null;
  const allowed = entry => hasModule(who, entry.module);
  const entryOf = name => {
    const entry = registry.get(name);
    if (!entry) throw new ToolError(`Ferramenta desconhecida: ${name}.`);
    if (!allowed(entry)) throw new ToolError('Seu usuário não tem permissão para este módulo.');
    return entry;
  };
  const contextOf = state => ({ agency, workspace, state, zone: state?.profile?.timezone || 'America/Sao_Paulo' });

  /** "$n" → { kind, title, flowId? } do que os itens anteriores da proposta criam. */
  function refsOf(items, ctx) {
    const refs = new Map();
    items.forEach((item, index) => {
      if (!item?.creates) return;
      const args = plainArgs(item.args);
      const ref = { kind: item.creates, title: String(args.name || args.title || args.titulo || args.summary || '').slice(0, 120) };
      if (item.creates === 'demand') {
        try { ref.flowId = prepareProductionWrite(item.tool, args, ctx).command.data.flowId; } catch { /* conferido ao propor */ }
      }
      refs.set(`$${index + 1}`, ref);
    });
    return refs;
  }
  function checkRefs(args, refs) {
    for (const [key, value] of Object.entries(args)) {
      if (typeof value !== 'string' || !REF.test(value)) continue;
      const kind = refKind(key);
      if (!kind || refs.get(value)?.kind !== kind) throw new ToolError(`"${value}" não aponta para ${createdKind[kind] || 'um item criado'} antes nesta proposta.`);
    }
  }

  return {
    defs: [...registry.values()].filter(allowed).map(entry => entry.def),
    rounds: ACCOUNT_TOOL_ROUNDS,

    /** A linha de andamento: sem `phase`, a de começo; com 'ok' ou 'failed', a de fim. */
    label(name, args, phase = '') {
      const entry = registry.get(name);
      if (!entry) return !phase ? 'Consultando…' : phase === 'ok' ? 'Consulta feita' : 'Consulta não feita';
      if (entry.access === 'read') return !phase ? `Consultando: ${entry.title}…` : `${phase === 'ok' ? 'Consulta feita' : 'Consulta não feita'}: ${entry.title}`;
      return !phase ? `Preparando: ${entry.title}…` : `${phase === 'ok' ? 'Preparado' : 'Não preparado'}: ${entry.title}`;
    },

    /**
     * Uma chamada do modelo. Leitura: { result }. Escrita: { result, proposal: { tool, args, line, send, creates? } },
     * sem mudar nada; `items` são os itens já propostos nesta resposta. Erro volta como { result: { ok: false } }.
     */
    async run(name, rawArgs, items = []) {
      try {
        const entry = entryOf(name);
        const args = plainArgs(rawArgs);
        const ctx = contextOf(await loadView());
        if (entry.access === 'read') {
          if (entry.production) return { result: fit(readProduction(name, args, ctx).result) };
          const value = await entry.tool.run({ state: ctx.state, args: checkArguments(entry.tool.inputSchema, args), act: () => { throw new ToolError('Uma consulta não muda nada.'); } });
          return { result: fit({ ok: true, ...hideContacts(value) }) };
        }
        if (items.length >= PROPOSAL_ITEMS) throw new ToolError(`Proponho no máximo ${PROPOSAL_ITEMS} ações por vez. Proponha as ${PROPOSAL_ITEMS} primeiras e diga que o resto vem depois da confirmação.`);
        const refs = refsOf(items, ctx);
        let line, creates;
        if (entry.production) ({ line, creates } = prepareProductionWrite(name, args, { ...ctx, refs }));
        else {
          const checked = checkArguments(entry.tool.inputSchema, args);
          checkRefs(checked, refs);
          line = entry.tool.describe({ args: checked, state: ctx.state, refs });
          creates = entry.tool.creates;
        }
        const proposal = { tool: name, args, line, send: entry.access === 'send', ...(creates && { creates }) };
        return { result: { ok: true, proposta: line, ...(creates && { referencia: `$${items.length + 1}` }) }, proposal };
      } catch (error) {
        return { result: failureOf(error) };
      }
    },

    /**
     * Roda os itens confirmados, em ordem, como a pessoa: { ok: true, id, kind, action? } | { ok: false, error }
     * | { ok: false, skipped: true } (depende de um item que não deu certo). A Produção prepara de novo com o
     * estado de agora; módulos e regras são conferidos de novo item por item.
     */
    async execute(items) {
      const results = [];
      for (const [index, item] of (items || []).entries()) {
        try {
          const args = { ...plainArgs(item?.args) };
          let skipped = false;
          for (const [key, value] of Object.entries(args)) {
            const m = typeof value === 'string' && refKind(key) ? REF.exec(value) : null;
            if (!m) continue;
            const before = Number(m[1]) >= 1 && Number(m[1]) <= index ? results[Number(m[1]) - 1] : null;
            if (!before?.ok) { skipped = true; break; }
            args[key] = before.id;
          }
          if (skipped) { results.push({ ok: false, skipped: true }); continue; }
          const entry = entryOf(item?.tool);
          if (entry.access === 'read') throw new ToolError(`Ação desconhecida: ${item.tool}.`);
          const ctx = contextOf(await loadView());
          if (entry.production) {
            const prepared = prepareProductionWrite(item.tool, args, ctx);
            const out = await runCommand(prepared.command);
            const id = out?.id || prepared.demandId;
            const action = prepared.creates ? demandReport(agency, clientOf(agency, workspace, out.state), out.state, id).action : null;
            results.push({ ok: true, id, kind: 'demand', ...(action && { action }) });
            continue;
          }
          const checked = checkArguments(entry.tool.inputSchema, args);
          const value = await entry.tool.run({ state: ctx.state, args: checked, act: command => runCommand(command) });
          if (value?.sent === false) throw new ToolError(`A mensagem ficou na conversa, mas não saiu: ${value.reason || 'o provedor recusou o envio'}.`);
          // O que foi criado ou, numa mudança, o registro em que ela mexeu (a demanda do conteúdo vem no resultado): o
          // cartão linka para ele.
          const target = targets.find(([field]) => checked[field]);
          const kind = entry.tool.creates || (value?.demandId ? 'demand' : target?.[1]) || '';
          const id = entry.tool.creates ? value?.[`${entry.tool.creates}Id`] || '' : value?.demandId || (target ? checked[target[0]] : '');
          results.push({ ok: true, id, kind });
        } catch (error) {
          results.push({ ok: false, error: String(error?.message || 'Não foi possível concluir.') });
        }
      }
      return results;
    }
  };
}
