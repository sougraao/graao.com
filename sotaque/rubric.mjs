// A rubrica da avaliação de cada turno. A versão vai junto de cada avaliação gravada: mudar critério ou prompt muda a
// versão, e o histórico continua comparável. O que o modelo devolve só é usado depois de passar por readEvaluation.
export const RUBRIC_VERSION = 'sotaque-2026.1';

export const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export const PILLARS = ['grammar', 'vocabulary', 'comprehension', 'naturalness'];
export const SEVERITIES = ['comunicação', 'precisão', 'estilo'];

const score = value => Number.isInteger(value) && value >= 0 && value <= 100;
const text = (value, max) => typeof value === 'string' && value.trim() !== '' && value.length <= max;

/**
 * A avaliação validada, ou null. A pronúncia fica sempre null na fase 1: o modelo não ouve fonemas, então uma nota
 * dada por ele seria inventada.
 * @returns {{ cefr: string, confidence: number, pillars: Record<string, number|null>, correction: null | { said: string, better: string, rule_pt: string, severity: string }, reply_goal: string } | null}
 */
export function readEvaluation(raw) {
  let value = raw;
  if (typeof raw === 'string') {
    try { value = JSON.parse(raw); } catch { return null; }
  }
  if (!value || typeof value !== 'object') return null;
  const { cefr, confidence, pillars, correction, reply_goal } = value;
  if (!CEFR.includes(cefr)) return null;
  if (typeof confidence !== 'number' || !(confidence >= 0 && confidence <= 1)) return null;
  if (!pillars || typeof pillars !== 'object' || !PILLARS.every(name => score(pillars[name]))) return null;
  let fix = null;
  if (correction != null) {
    if (typeof correction !== 'object' || !text(correction.said, 300) || !text(correction.better, 300)
      || !text(correction.rule_pt, 300) || !SEVERITIES.includes(correction.severity)) return null;
    fix = { said: correction.said.trim(), better: correction.better.trim(), rule_pt: correction.rule_pt.trim(), severity: correction.severity };
  }
  return {
    cefr, confidence,
    pillars: { ...Object.fromEntries(PILLARS.map(name => [name, pillars[name]])), pronunciation: null },
    correction: fix,
    reply_goal: typeof reply_goal === 'string' ? reply_goal.slice(0, 300) : '',
  };
}

/** O formato pedido ao modelo (JSON Schema estrito da Responses API). */
export const EVALUATION_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['cefr', 'confidence', 'pillars', 'correction', 'reply_goal'],
  properties: {
    cefr: { type: 'string', enum: CEFR },
    confidence: { type: 'number' },
    pillars: {
      type: 'object', additionalProperties: false, required: [...PILLARS, 'pronunciation'],
      properties: { ...Object.fromEntries(PILLARS.map(name => [name, { type: 'integer' }])), pronunciation: { type: 'null' } },
    },
    correction: {
      anyOf: [{ type: 'null' }, {
        type: 'object', additionalProperties: false, required: ['said', 'better', 'rule_pt', 'severity'],
        properties: { said: { type: 'string' }, better: { type: 'string' }, rule_pt: { type: 'string' }, severity: { type: 'string', enum: SEVERITIES } },
      }],
    },
    reply_goal: { type: 'string' },
  },
};
