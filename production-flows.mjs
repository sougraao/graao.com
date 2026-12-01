// Comandos dos fluxos de produção no documento da agência (spec 4.1, 4.3 e 4.5).
import { flowProblems, productionLimits } from './ui/production-data.js';

const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const text = value => typeof value === 'string' ? value.trim() : '';
const KINDS = ['post', 'general'];
const MOVE = ' Duplique o fluxo, ajuste a cópia e arquive o antigo.';
const tooMany = `A agência pode ter no máximo ${productionLimits.flows} fluxos, contando os arquivados.`;

function cleanSteps(raw, uid) {
  if (!Array.isArray(raw)) return fail('O fluxo precisa de ao menos 2 etapas.');
  return raw.map(s => {
    const step = s && typeof s === 'object' ? s : {};
    return { id: text(step.id) || uid(), name: text(step.name), phase: step.phase, days: step.days, marker: step.marker || '' };
  });
}

const marked = flow => new Set(flow.steps.filter(s => s.marker).map(s => `${s.id}:${s.marker}`));

/** Spec 4.5: o que não pode mudar num fluxo salvo. */
function checkInUse(before, next) {
  if (next.kind !== before.kind) fail(`Não é possível mudar o tipo de um fluxo em uso.${MOVE}`);
  const a = marked(before), b = marked(next);
  if (a.size !== b.size || [...a].some(x => !b.has(x))) fail(`Não é possível acrescentar, remover ou trocar as marcas de um fluxo em uso.${MOVE}`);
  for (const s of before.steps) {
    const kept = next.steps.find(x => x.id === s.id);
    if (s.marker && kept && kept.phase !== s.phase) fail(`Não é possível mudar a fase de uma etapa com marca.${MOVE}`);
  }
}

/** Quem usa o fluxo, para a confirmação: até 3 subcontas pelo nome e "e mais N". */
function usedBy({ demands, accounts }) {
  const names = accounts.slice(0, 3).join(', ') + (accounts.length > 3 ? ` e mais ${accounts.length - 3}` : '');
  return `${demands} demanda${demands === 1 ? ' usa' : 's usam'} este fluxo (${names})`;
}

/**
 * Excluir um fluxo leva junto as demandas dele, em todas as subcontas. Sem a contagem, recusa. Com demandas, só passa
 * quando `confirmed` é exatamente o número delas: se apareceu outra desde a confirmação, a pessoa confirma de novo.
 */
export function confirmFlowDelete(flowUse, confirmed) {
  if (!flowUse || !Number.isInteger(flowUse.demands)) fail('Não foi possível conferir as demandas deste fluxo. Tente de novo.');
  const n = flowUse.demands;
  if (n > 0 && confirmed !== n) {
    throw Object.assign(new Error(`${usedBy(flowUse)}. ${n === 1 ? 'Ela sai' : `As ${n} saem`} junto com o fluxo, com comentários e histórico, e não dá para desfazer. Os posts ligados continuam no planejador.`),
      { status: 409, code: 'FLOW_HAS_DEMANDS', demands: n });
  }
}

/**
 * Executa um comando `production-flow-*`. Devolve o id do fluxo e troca a versão da lista a cada mudança.
 * `flowUse` = { demands, accounts } conta as demandas do fluxo em todas as subcontas; só a exclusão usa, e sem ele recusa.
 */
export function productionFlowCommand(agency, type, id, d, { uid, now, log, flowUse }) {
  const flows = agency.productionFlows;
  const find = () => flows.find(f => f.id === id) || fail('Fluxo não encontrado.');
  const changed = () => { agency.productionFlowsVersion = uid(); };
  switch (type) {
    case 'production-flow-save': {
      const before = id ? find() : null;
      const kind = d.kind === undefined && before ? before.kind : d.kind;
      if (!KINDS.includes(kind)) fail('Escolha o tipo do fluxo: post ou demanda avulsa.');
      if (!before && flows.length >= productionLimits.flows) fail(tooMany);
      const next = { id: before?.id || uid(), name: text(d.name), kind, archived: before ? before.archived : false, updated: now(), steps: cleanSteps(d.steps, uid) };
      if (before) checkInUse(before, next);
      const problems = flowProblems(next);
      if (problems.length) fail(problems[0]);
      if (before) Object.assign(before, next); else flows.push(next);
      log('Production flow saved', next.name);
      changed();
      return next.id;
    }
    case 'production-flow-duplicate': {
      const source = find();
      if (flows.length >= productionLimits.flows) fail(tooMany);
      const copy = { id: uid(), name: `Cópia de ${source.name}`.slice(0, productionLimits.name), kind: source.kind, archived: false, updated: now(),
        steps: source.steps.map(s => ({ ...s, id: uid() })) };
      flows.push(copy);
      log('Production flow duplicated', copy.name);
      changed();
      return copy.id;
    }
    case 'production-flow-archive': {
      const flow = find();
      if (typeof d.archived !== 'boolean') fail('Informe se o fluxo deve ser arquivado ou restaurado.');
      flow.archived = d.archived; flow.updated = now();
      log(d.archived ? 'Production flow archived' : 'Production flow restored', flow.name);
      changed();
      return flow.id;
    }
    // O fluxo sai com as demandas dele: uma demanda sem o fluxo perde as etapas e o prazo. O servidor tira as demandas
    // das subcontas (server.mjs, `production-flow-delete`); aqui só confere a confirmação e tira o fluxo da agência.
    case 'production-flow-delete': {
      const flow = find();
      confirmFlowDelete(flowUse, d.demands);
      flows.splice(flows.indexOf(flow), 1);
      const n = flowUse.demands;
      log('Production flow deleted', flow.name, n ? `${n} demanda${n === 1 ? ' excluída' : 's excluídas'} junto` : '');
      changed();
      return flow.id;
    }
    default: return fail('Comando de fluxo desconhecido.');
  }
}
