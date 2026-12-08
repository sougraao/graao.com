import { createHash } from 'node:crypto';
import { AGENT_OUTCOMES } from './ui/workflow-data.js';

// Agents have no triggers: an automation calls them with the "Agente de IA" node. An agent published with "Cliente
// respondeu" used to answer every message by itself; it becomes an active automation that does the same thing.
//
// A workspace is hydrated on every read and saved only when something changes, so this can run on several reads
// before one is saved: the ids come from the agent's id, and every read builds the same automation.
const hex = (agentId, part) => createHash('sha1').update(`agent-node:${agentId}:${part}`).digest('hex');
const stepId = (agentId, part) => `n${hex(agentId, part).slice(0, 10)}`;
const flowId = agentId => { const h = hex(agentId, 'workflow'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`; };

const answeredAlone = agent => Boolean(agent?.published?.triggers?.some(trigger => trigger?.type === 'customer-replied'));

/** Creates the automation of each agent that answered by itself, once per workspace. Returns how many it created.
 * A workspace with no such agent is left as it was (no mark): an agent can no longer get that trigger. */
export function migrateAgentTriggers(state, { now = () => new Date().toISOString() } = {}) {
  if (state.migrations?.agentNode || !(state.agents || []).some(answeredAlone)) return 0;
  const at = now();
  state.migrations = { ...state.migrations, agentNode: at };
  state.workflows ??= [];
  // With several such agents, only the one published last answered: only its automation is active.
  const last = state.agents.filter(answeredAlone).sort((a, b) => String(b.published.at || '').localeCompare(String(a.published.at || '')))[0];
  let created = 0;
  for (const agent of state.agents) {
    if (!answeredAlone(agent)) continue;
    const id = flowId(agent.id);
    if (state.workflows.some(row => row.id === id)) continue;
    state.workflows.push({ id, created: agent.published.at || at, updated: agent.published.at || at, name: `Agente ${agent.name} responde sozinho`, active: agent === last, folderId: '', allowReentry: true, fired: {},
      aiKey: agent.published.aiKey || null,
      triggers: [{ id: stepId(agent.id, 'trigger'), type: 'customer_replied', config: { channel: '', keyword: '' } }],
      // The agent never answered e-mails or comments.
      steps: [{ id: stepId(agent.id, 'gate'), type: 'if_else', config: { match: 'all', conditions: [
        { subject: 'trigger', key: 'channel', op: 'not_equals', value: 'Email' },
        { subject: 'trigger', key: 'kind', op: 'not_equals', value: 'comment' }] },
      yes: [{ id: stepId(agent.id, 'agent'), type: 'ai_agent_step', config: { agentId: agent.id, takeover: 'conversation', mode: 'auto', channel: 'last', serviceId: '', goal: '', variable: 'resposta_agente', timeoutHours: '' },
        // Handing off kept the agent quiet with the contact for 24 hours: the run waits there, so the next message does
        // not start the automation again.
        routes: AGENT_OUTCOMES.map(([route, label]) => ({ id: route, label, steps: route === 'handoff'
          ? [{ id: stepId(agent.id, 'handoff-wait'), type: 'wait', config: { mode: 'delay', amount: 24, unit: 'hours' } }] : [] })) }], no: [] }] });
    created++;
  }
  return created;
}
