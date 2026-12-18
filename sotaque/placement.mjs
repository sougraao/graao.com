// O nivelamento do Sotaque, sem IA: a ordem das etapas, as perguntas e a nota final. As falas já chegam avaliadas
// (tutor.mjs chama a IA); aqui só se decide o que vem depois e o que o conjunto diz.
//
// Etapas: self_level (menu) → q1..q3 (questões da faixa) → describe (cena e áudio de até 2 min) → talk1, talk2 → fim.
import { menuText } from './commands.mjs';
import { QUESTIONS, SCENES, SELF_LEVELS, TALK, imagePath } from './content/placement.mjs';

export const STEPS = ['self_level', 'q1', 'q2', 'q3', 'describe', 'talk1', 'talk2'];
export const isSpeakingStep = step => ['describe', 'talk1', 'talk2'].includes(step);
const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const PILLARS = ['grammar', 'vocabulary', 'comprehension', 'naturalness'];
const MIN_SECONDS = 20;
const MIN_CONFIDENCE = 0.4;

const TIPS = {
  grammar: 'Gramática: conte o que você fez ontem usando o passado (went, saw, made). É o ponto que mais vai render agora.',
  vocabulary: 'Vocabulário: escolha um tema por semana e use 5 palavras novas dele nas suas respostas.',
  comprehension: 'Compreensão: quando não entender, mande "devagar" e ouça o áudio do tutor de novo antes de responder.',
  naturalness: 'Naturalidade: responda com frases completas e ligue as ideias com because, so e but.',
};

const pick = (list, count, random) => {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
};
const question = (state, step) => QUESTIONS.find(item => item.id === state.questions[Number(step.slice(1)) - 1]);

/** As opções de uma etapa de menu, para readChoice. */
export function optionsFor(state) {
  if (state.step === 'self_level') return SELF_LEVELS.map(level => level.label);
  if (/^q[1-3]$/.test(state.step)) return question(state, state.step)?.options || [];
  return [];
}

/** A pergunta da etapa atual, para mandar ou repetir: { text, image? }. */
export function askFor(state) {
  const { step } = state;
  if (step === 'self_level') return { text: menuText('Para começar: qual é o seu nível de inglês hoje?', optionsFor(state)) };
  if (/^q[1-3]$/.test(step)) {
    const item = question(state, step);
    return { text: menuText(`Pergunta ${step.slice(1)} de 3. ${item.prompt}`, item.options) };
  }
  if (step === 'describe') {
    const scene = SCENES.find(item => item.id === state.scene) || SCENES[0];
    return scene.available
      ? { text: 'Agora mande um áudio (até 2 minutos) descrevendo esta imagem em inglês. Pode falar com calma.', image: imagePath(scene) }
      : { text: `Agora imagine esta cena: ${scene.text_pt}\nMande um áudio (até 2 minutos) descrevendo a cena em inglês. Pode falar com calma.` };
  }
  if (step === 'talk1') return { text: `Quase lá. Responda em inglês, de preferência por áudio:\n${TALK[0]}` };
  if (step === 'talk2') return { text: `Última pergunta:\n${TALK[1]}` };
  return { text: '' };
}

/** A cena da etapa describe, em inglês, para a avaliação. */
export const sceneCaption = state => (SCENES.find(item => item.id === state.scene) || SCENES[0]).caption_en;
export const talkPrompt = step => (step === 'talk1' ? TALK[0] : step === 'talk2' ? TALK[1] : '');

/**
 * A próxima etapa. Sem estado, começa. `answer` é { choice } nas etapas de menu e { sample } nas de fala, com
 * sample = { cefr, confidence, pillars, seconds, words }. Resposta inválida repete a etapa (repeat: true).
 * @returns {{ state: object, ask: { text: string, image?: string, repeat?: boolean } }}
 */
export function nextPlacementStep(state, answer, { random = Math.random } = {}) {
  if (!state) {
    const fresh = { step: 'self_level', band: null, questions: [], correct: 0, samples: [], scene: pick(SCENES, 1, random)[0].id, paused: false, done: false };
    return { state: fresh, ask: askFor(fresh) };
  }
  const next = structuredClone(state);
  const repeat = hint => ({ state: next, ask: { text: `${hint}\n\n${askFor(next).text}`, image: askFor(next).image, repeat: true } });
  if (next.step === 'self_level') {
    const level = SELF_LEVELS[(answer?.choice || 0) - 1];
    if (!level) return repeat('Responda com o número de uma das opções.');
    next.band = level.band;
    next.questions = pick(QUESTIONS.filter(item => item.band === level.band), 3, random).map(item => item.id);
  } else if (/^q[1-3]$/.test(next.step)) {
    const item = question(next, next.step);
    if (!answer?.choice || answer.choice > item.options.length) return repeat('Responda com o número de uma das opções.');
    if (answer.choice - 1 === item.answer) next.correct += 1;
  } else if (isSpeakingStep(next.step)) {
    if (!answer?.sample) return repeat('Não consegui ouvir essa resposta.');
    next.samples.push({ step: next.step, ...answer.sample });
  }
  const index = STEPS.indexOf(next.step);
  if (index === STEPS.length - 1) {
    next.step = 'done';
    next.done = true;
    next.result = scorePlacement(next);
    return { state: next, ask: { text: '' } };
  }
  next.step = STEPS[index + 1];
  return { state: next, ask: askFor(next) };
}

/**
 * O nível estimado. Amostra curta (menos de 20 s de fala, contando 2 palavras escritas como 1 s) ou confiança média
 * abaixo de 0,4 não dá nível: cefr null, e o tutor diz que ainda está aprendendo o nível da pessoa.
 * @returns {{ cefr: string | null, confidence: number, pillars: Record<string, number|null>, tips: [string, string] }}
 */
export function scorePlacement(state) {
  const samples = (state.samples || []).filter(sample => sample.cefr);
  const amount = (state.samples || []).reduce((sum, sample) => sum + (Number(sample.seconds) || 0) + (Number(sample.words) || 0) / 2, 0);
  const average = list => (list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null);
  const pillars = Object.fromEntries(PILLARS.map(name => {
    const value = average(samples.map(sample => sample.pillars?.[name]).filter(Number.isFinite));
    return [name, value == null ? null : Math.round(value)];
  }));
  if (pillars.comprehension != null && state.questions?.length) {
    pillars.comprehension = Math.round(pillars.comprehension * 0.7 + (state.correct / state.questions.length) * 100 * 0.3);
  }
  pillars.pronunciation = null;
  const weakest = PILLARS.filter(name => pillars[name] != null).sort((a, b) => pillars[a] - pillars[b]);
  const tips = [...weakest, ...PILLARS].filter((name, index, list) => list.indexOf(name) === index).slice(0, 2).map(name => TIPS[name]);
  const meanConfidence = average((state.samples || []).map(sample => Number(sample.confidence) || 0)) || 0;
  const confidence = Math.round(meanConfidence * Math.min(1, amount / 60) * 100) / 100;
  if (!samples.length || amount < MIN_SECONDS || meanConfidence < MIN_CONFIDENCE) return { cefr: null, confidence, pillars, tips };
  let level = average(samples.map(sample => CEFR.indexOf(sample.cefr)));
  if (state.questions?.length === 3) level += state.correct === 3 ? 0.4 : state.correct <= 1 ? -0.4 : 0;
  return { cefr: CEFR[Math.min(5, Math.max(0, Math.round(level)))], confidence, pillars, tips };
}
