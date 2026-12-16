// O turno do Sotaque: recebe o contexto do banco (go_sotaque_context) e a mensagem, decide o que fazer e devolve tudo
// o que o turno produziu, no formato de go_sotaque_job_finish, mais os áudios a gravar no R2. Não fala com o banco,
// com o R2 nem com o WhatsApp: o worker faz isso.
//
// Ordem: comando ou frase de controle → limite do dia → orçamento do mês → nivelamento → prática.
import { randomUUID } from 'node:crypto';
import { menuText, readChoice, readCommand, readIntent } from './commands.mjs';
import { askFor, isSpeakingStep, nextPlacementStep, optionsFor, sceneCaption, talkPrompt } from './placement.mjs';
import { RUBRIC_VERSION } from './rubric.mjs';
import { TUTORS, tutorById } from './tutors.mjs';

export const DEFAULT_LIMITS = { audiosPerDay: 20, secondsPerDay: 600, textsPerDay: 100, maxAudioSeconds: 300, budgetMicros: Infinity };

/** Os limites do ambiente (SOTAQUE_AUDIOS_DIA, SOTAQUE_SEGUNDOS_DIA, SOTAQUE_TEXTOS_DIA, SOTAQUE_ORCAMENTO_MENSAL_USD). */
export function limitsFromEnv(env = process.env) {
  const number = (name, fallback) => (Number(env[name]) > 0 ? Number(env[name]) : fallback);
  return {
    ...DEFAULT_LIMITS,
    audiosPerDay: number('SOTAQUE_AUDIOS_DIA', 20),
    secondsPerDay: number('SOTAQUE_SEGUNDOS_DIA', 600),
    textsPerDay: number('SOTAQUE_TEXTOS_DIA', 100),
    budgetMicros: Number(env.SOTAQUE_ORCAMENTO_MENSAL_USD) > 0 ? Math.round(Number(env.SOTAQUE_ORCAMENTO_MENSAL_USD) * 1e6) : Infinity,
  };
}

const TOPICS = ['Conversa livre', 'Trabalho', 'Viagem', 'Entrevista de emprego', 'Dia a dia'];
const MENU = ['Praticar', 'Trocar tema', 'Trocar tutor', 'Minha evolução', 'Preferências', 'Ajuda'];
const LINK = 'https://graao.com/sotaque';
const DAY = 24 * 60 * 60 * 1000;
const CONFIDENCE_FLOOR = 0.5;

/** Todos os textos do bot, em português, num lugar só. O nível é sempre "estimado". */
export const SAY = {
  // Para quem ainda não está ligado: o worker manda direto, sem caixa de saída.
  unknown: 'O Sotaque é para quem está na rede do graao. Se você já está, ligue seu WhatsApp em graao.com/sotaque.',
  codeInvalid: 'Esse código não vale mais: ele dura 15 minutos e só pode ser usado uma vez. Gere outro em graao.com/sotaque.',
  phoneTaken: 'Este WhatsApp já está ligado a outro perfil do graao. Para trocar, desligue o número no outro perfil em graao.com/sotaque.',
  tooMany: 'Foram muitas tentativas com código errado hoje. Tente de novo amanhã, com um código novo de graao.com/sotaque.',
  notMember: 'O Sotaque é para quem está ativo na rede do graao. Confira sua conta em graao.com/sotaque.',
  failed: 'Tive um problema para responder agora. Pode mandar de novo daqui a pouco?', // igual em go_sotaque_claim
  welcomeBack: name => `Que bom ter você de volta, ${name}! Seu WhatsApp está ligado ao Sotaque outra vez. Seu nível e seu histórico continuam aqui: é só mandar um áudio ou uma mensagem em inglês.`,
  welcome: name =>`Oi, ${name}! Seu WhatsApp está ligado ao Sotaque. Eu sou um tutor de inglês feito com IA. `
    + 'Vamos começar com um nivelamento rápido, de uns 5 minutos. Se quiser parar no meio, mande "menu".',
  repeat: 'Não consegui entender bem esse áudio. Pode mandar de novo, falando um pouco mais perto do celular?',
  resend: 'Esse áudio chegou vazio ou com defeito. Pode gravar e mandar de novo?',
  tooLong: 'Esse áudio passou de 5 minutos. Mande áudios mais curtos, de até 2 minutos, que eu respondo cada um.',
  onlyTextAudio: 'Aqui eu entendo texto e áudio. Mande sua resposta escrita ou gravada.',
  limit: 'Por hoje você chegou ao limite de prática do Sotaque. Amanhã a gente continua!',
  budget: 'O Sotaque está pausado por alguns dias para ajustes. Assim que voltar, eu te aviso por aqui.',
  voiceDown: '(áudio indisponível agora)',
  formatText: 'Combinado: a partir de agora eu respondo por texto. Para voltar ao áudio, mande "áudio".',
  formatAudio: 'Combinado: a partir de agora eu respondo com áudio. Para receber só texto, mande "texto".',
  paused: 'Pronto, pausei os lembretes. Para voltar a recebê-los, mande "voltar". Para desligar o Sotaque de vez, mande "sair".',
  resumed: 'Lembretes ligados de novo.',
  confirmExit: 'Quer mesmo desligar seu WhatsApp do Sotaque? Seus lembretes param e o número sai do seu perfil.\nResponda 1 para desligar ou 2 para continuar.',
  exited: `Pronto, desliguei seu WhatsApp do Sotaque. Seu nível e seu histórico continuam em ${LINK}, e você pode ligar de novo quando quiser.`,
  stayed: 'Combinado, continuo por aqui.',
  nothingToFix: 'Na sua última fala não achei nada importante para corrigir.',
  nothingYet: 'Ainda não tenho uma fala minha para isso. Mande uma mensagem em inglês primeiro.',
  topic: topic => (topic ? `Tema trocado para "${topic}". Me conte algo sobre isso, de preferência por áudio.` : 'Voltamos para conversa livre. Sobre o que você quer falar?'),
  tutor: tutor => `Agora quem conversa com você é ${tutor.name} (sotaque ${tutor.accent}). Seu nível e seu histórico continuam os mesmos.`,
  practice: tutor => `Vamos lá! Mande um áudio ou uma mensagem em inglês que ${tutor.name} responde.`,
  translated: text => `Tradução: ${text}`,
  correction: fix => `✗ ${fix.said} → ✓ ${fix.better} · ${fix.rule_pt}`,
  reminder: topic => `Hora do seu inglês de hoje!${topic ? ` Tema: ${topic}.` : ''} Responda com um áudio contando como foi o seu dia.`,
  help: 'Comandos do Sotaque:\nmenu · traduz · corrige · devagar · texto · áudio · tema <assunto> · minha evolução · pausar · voltar · sair\n'
    + `Preferências e histórico: ${LINK}`,
  preferences: settings => `Suas preferências: respostas por ${settings.format === 'text' ? 'texto' : 'áudio'}, `
    + `modo fluência ${settings.fluency ? 'ligado' : 'desligado'}, lembrete ${settings.reminder_at ? `às ${settings.reminder_at}` : 'desligado'}.\n`
    + `Para mudar, mande "texto", "áudio", "tema <assunto>" ou abra ${LINK}.`,
  progress: ({ cefr, streak, minutes, week }) => `Sua evolução no Sotaque:\n`
    + `${cefr ? `Nível ${cefr} (estimado)` : 'Nível: ainda aprendendo seu nível'}\n`
    + `${streak} ${streak === 1 ? 'dia seguido' : 'dias seguidos'} · ${week} min nesta semana · ${minutes} min de conversa no total\n`
    + `Detalhes em ${LINK}`,
  result: result => (result.cefr
    ? `Pronto! Seu nível estimado de inglês é ${result.cefr} (estimado). Ele vai se ajustando conforme você pratica.`
    : 'Pronto! Por enquanto sigo ainda aprendendo seu nível: preciso ouvir um pouco mais de você. Ele aparece depois de algumas conversas.')
    + `\n\nDuas dicas para começar:\n1. ${result.tips[0]}\n2. ${result.tips[1]}`,
};

const plainSettings = settings => ({ tutor: '', topic: '', fluency: false, format: 'audio', reminder_at: null, paused: false, ...settings });
const isoMonth = now => now.toISOString().slice(0, 7).replace('-', '/');

export async function handleTurn({ context, input, ai, limits = {}, now = new Date(), random = Math.random, newId = randomUUID }) {
  const limit = { ...DEFAULT_LIMITS, ...limits };
  const learner = context.learner;
  const settings = plainSettings(learner.settings);
  const state = structuredClone(learner.state || {});
  const pending = state.pending;
  delete state.pending;
  const result = {
    messages: [], outbox: [], audioToStore: [], inbound_patch: {}, learner_patch: {},
    usage: { audios: 0, seconds: 0, texts: 0, practice: 0, cost_micros: 0 },
  };
  let inboundCost = 0;
  const changed = {};
  const set = patch => { Object.assign(changed, patch); Object.assign(settings, patch); };
  const say = (text, image) => {
    if (image) result.outbox.push({ kind: 'image', file: image, text });
    else result.outbox.push({ kind: 'text', text });
    result.messages.push({ id: newId(), text });
  };
  const spend = (micros, inbound = false) => { result.usage.cost_micros += micros || 0; if (inbound) inboundCost += micros || 0; };
  const done = () => {
    if (Object.keys(changed).length) result.learner_patch.settings = changed;
    result.learner_patch.state = state;
    if (inboundCost) result.inbound_patch.cost_micros = inboundCost;
    return result;
  };
  const tutor = () => tutorById(settings.tutor);

  /** A fala do tutor, em texto e (no formato áudio) em nota de voz. Voz que falha não segura a resposta. */
  async function reply(text, { slow = false, forceAudio = false, cost = 0 } = {}) {
    const id = newId();
    if (settings.format === 'audio' || forceAudio) {
      try {
        const spoken = await ai.speak({ text, voice: tutor().voice, accent: tutor().accentEn, slow });
        const key = `tutor/${learner.person_id}/${isoMonth(now)}/${id}.ogg`;
        result.audioToStore.push({ key, bytes: spoken.bytes, mime: spoken.mime });
        if (!forceAudio) result.outbox.push({ kind: 'text', text });
        result.outbox.push({ kind: 'audio', r2_key: key, mime: spoken.mime });
        result.messages.push({ id, text, audio_key: key, audio_expires_at: new Date(now.getTime() + 30 * DAY).toISOString(), cost_micros: cost + spoken.costMicros });
        spend(spoken.costMicros);
        return;
      } catch {
        result.outbox.push({ kind: 'text', text: `${text}\n${SAY.voiceDown}` });
        result.messages.push({ id, text, cost_micros: cost });
        return;
      }
    }
    result.outbox.push({ kind: 'text', text });
    result.messages.push({ id, text, cost_micros: cost });
  }

  const placementOpen = () => state.placement && !state.placement.done;
  const ask = next => say(next.text, next.image);
  const resumePlacement = () => { state.placement.paused = false; ask(askFor(state.placement)); };

  // ------------------------------------------------------------ entradas sem fala do aluno
  if (input.kind === 'link_ok' && state.placement?.done) {
    say(SAY.welcomeBack(learner.name || 'tudo bem'));
    return done();
  }
  if (input.kind === 'link_ok') {
    say(SAY.welcome(learner.name || 'tudo bem'));
    const first = nextPlacementStep(null, null, { random });
    state.placement = first.state;
    ask(first.ask);
    return done();
  }
  if (input.kind === 'reminder') {
    say(SAY.reminder(settings.topic));
    return done();
  }
  if (input.kind === 'other') {
    say(SAY.onlyTextAudio);
    return done();
  }

  const typed = input.kind === 'text' ? String(input.text || '').slice(0, 4000) : '';
  if (input.kind === 'text') result.usage.texts = 1;

  const used = context.usage_today || {};
  const overBudget = (Number(context.month_cost_micros) || 0) >= limit.budgetMicros;
  /** Barra o turno no limite do dia ou no orçamento do mês: nada é contado, o aviso sai uma vez por dia. */
  const stopHere = () => {
    result.usage = { audios: 0, seconds: 0, texts: 0, practice: 0, cost_micros: 0 };
    if (!used.limit_noticed) {
      say(overBudget ? SAY.budget : SAY.limit);
      result.usage.limit_notice = true;
    }
    return done();
  };
  /** Comandos que chamam a IA (traduz, devagar) passam pelo mesmo portão de uma mensagem de texto. */
  const aiBlocked = () => overBudget || (used.texts || 0) >= limit.textsPerDay;

  // ------------------------------------------------------------ 1. escolhas, comandos e frases de controle
  if (typed) {
    if (pending && await choose(pending, typed)) return done();
    const command = readCommand(typed);
    if (command && ['traduz', 'devagar'].includes(command.command) && aiBlocked()) return stopHere();
    if (command) { await run(command.command, command.arg); return done(); }
    const intent = readIntent(typed);
    if (intent) {
      if (intent === 'format_text') await run('texto');
      else if (intent === 'format_audio') await run('audio');
      else if (intent === 'menu') await run('menu');
      else await run('pausar');
      return done();
    }
  }

  // ------------------------------------------------------------ 2. limite do dia e 3. orçamento do mês
  const seconds = input.kind === 'audio' ? Math.max(0, Math.round(Number(input.seconds) || 0)) : 0;
  const overDay = input.kind === 'audio'
    ? (used.audios || 0) >= limit.audiosPerDay || (used.seconds || 0) + seconds > limit.secondsPerDay
    : (used.texts || 0) >= limit.textsPerDay;
  if (overDay || overBudget) return stopHere();

  // ------------------------------------------------------------ a fala do aluno: texto ou áudio transcrito
  let transcript = typed;
  let heardSeconds = 0;
  if (input.kind === 'audio') {
    if (seconds > limit.maxAudioSeconds) { say(SAY.tooLong); return done(); }
    if (!input.bytes?.length || input.seconds === 0) { say(SAY.resend); return done(); }
    result.usage.audios = 1;
    result.usage.seconds = seconds;
    const key = `aluno/${learner.person_id}/${isoMonth(now)}/${input.messageId}.ogg`;
    result.audioToStore.push({ key, bytes: input.bytes, mime: input.mime || 'audio/ogg' });
    Object.assign(result.inbound_patch, { audio_key: key, audio_expires_at: new Date(now.getTime() + 90 * DAY).toISOString() });
    let heard;
    try {
      heard = await ai.transcribe({ bytes: input.bytes, mime: input.mime || 'audio/ogg', seconds: input.seconds });
    } catch (error) {
      if (error.status === 422 || error.status === 400) { say(SAY.resend); return done(); }
      throw error; // falha da OpenAI: o job volta para a fila
    }
    spend(heard.costMicros, true);
    transcript = heard.text;
    heardSeconds = Number(heard.seconds) || seconds;
    Object.assign(result.inbound_patch, { transcript: heard.text, confidence: heard.confidence });
    if (!heard.text || (heard.confidence != null && heard.confidence < CONFIDENCE_FLOOR)) {
      say(SAY.repeat);
      return done();
    }
  }

  // ------------------------------------------------------------ 4. nivelamento
  if (!state.placement) {
    const first = nextPlacementStep(null, null, { random });
    state.placement = first.state;
    ask(first.ask);
    return done();
  }
  if (placementOpen() && !state.placement.paused) {
    const step = state.placement.step;
    let answer;
    if (isSpeakingStep(step)) {
      const task = step === 'describe' ? `placement: describe this scene: ${sceneCaption(state.placement)}` : `placement: answer "${talkPrompt(step)}"`;
      const { evaluation, costMicros } = await ai.evaluate({ learner, transcript, history: [], task });
      spend(costMicros, true);
      Object.assign(result.inbound_patch, { evaluation, rubric_version: RUBRIC_VERSION });
      result.usage.practice = 1;
      answer = { sample: {
        cefr: evaluation?.cefr || null, confidence: evaluation?.confidence || 0, pillars: evaluation?.pillars || {},
        seconds: input.kind === 'audio' ? heardSeconds : 0, words: input.kind === 'text' ? transcript.split(/\s+/).filter(Boolean).length : 0,
      } };
    } else {
      answer = { choice: input.kind === 'text' ? readChoice(typed, optionsFor(state.placement)) : null };
    }
    const next = nextPlacementStep(state.placement, answer, { random });
    state.placement = next.state;
    if (!next.state.done) { ask(next.ask); return done(); }
    const score = next.state.result;
    // Amostra curta (cefr null) nunca apaga um nível que a pessoa já tinha.
    if (score.cefr || !learner.level?.cefr) result.learner_patch.level = { cefr: score.cefr, confidence: score.confidence, pillars: score.pillars };
    result.assessment = {
      answers: { band: next.state.band, correct: next.state.correct, questions: next.state.questions, samples: next.state.samples.length },
      pillars: score.pillars, cefr: score.cefr, confidence: score.confidence, rubric_version: RUBRIC_VERSION,
    };
    say(SAY.result(score));
    say(SAY.practice(tutor()));
    return done();
  }

  // ------------------------------------------------------------ 5. prática
  const history = [...(context.recent || []).filter(message => message.id !== input.messageId), { role: 'learner', text: transcript }];
  const { evaluation, costMicros } = await ai.evaluate({ learner, transcript, history, task: 'practice' });
  spend(costMicros, true);
  Object.assign(result.inbound_patch, { evaluation, rubric_version: RUBRIC_VERSION });
  result.usage.practice = 1;
  state.last_correction = evaluation?.correction || null;
  if (evaluation?.correction && !settings.fluency) say(SAY.correction(evaluation.correction));
  const answer = await ai.reply({ learner, tutor: tutor(), history, memories: context.memories || [], evaluation, mode: settings.fluency ? 'fluency' : 'practice' });
  spend(answer.costMicros);
  state.last_reply = answer.text;
  await reply(answer.text, { cost: answer.costMicros });
  return done();

  // ------------------------------------------------------------ comandos
  async function run(command, arg = '') {
    switch (command) {
      case 'menu':
        if (placementOpen()) state.placement.paused = true;
        state.pending = 'menu';
        say(menuText('O que você quer fazer?', MENU));
        return;
      case 'traduz': {
        if (!state.last_reply) return say(SAY.nothingYet);
        const translated = await ai.translate({ text: state.last_reply });
        spend(translated.costMicros);
        return say(SAY.translated(translated.text));
      }
      case 'corrige':
        return say(state.last_correction ? SAY.correction(state.last_correction) : SAY.nothingToFix);
      case 'devagar':
        if (!state.last_reply) return say(SAY.nothingYet);
        return reply(state.last_reply, { slow: true, forceAudio: true });
      case 'texto':
        set({ format: 'text' });
        say(SAY.formatText);
        if (placementOpen() && !state.placement.paused) ask(askFor(state.placement));
        return;
      case 'audio':
        set({ format: 'audio' });
        say(SAY.formatAudio);
        if (placementOpen() && !state.placement.paused) ask(askFor(state.placement));
        return;
      case 'tema':
        if (!arg) { state.pending = 'topic'; return say(menuText('Escolha um tema:', TOPICS)); }
        set({ topic: arg });
        return say(SAY.topic(arg));
      case 'evolucao':
        return say(SAY.progress({ cefr: learner.level?.cefr || null, streak: Number(learner.streak) || 0,
          minutes: Math.round((Number(learner.spoken_seconds) || 0) / 60), week: Math.round((Number(context.week_seconds) || 0) / 60) }));
      case 'pausar':
        set({ paused: true });
        return say(SAY.paused);
      case 'voltar': { // volta ao nivelamento pausado e religa os lembretes
        const wasPaused = settings.paused;
        if (wasPaused) set({ paused: false });
        if (placementOpen()) return resumePlacement();
        return say(wasPaused ? SAY.resumed : SAY.practice(tutor()));
      }
      case 'sair':
        state.pending = 'confirm_exit';
        return say(SAY.confirmExit);
      default:
        return say(SAY.help);
    }
  }

  /** Resposta a um menu pendente. Falso quando o texto não é uma escolha: ele segue como mensagem comum. */
  async function choose(kind, text) {
    if (kind === 'confirm_exit') {
      if (readChoice(text, ['desligar', 'continuar']) === 1) {
        result.learner_patch.status = 'unlinked';
        say(SAY.exited);
      } else say(SAY.stayed);
      return true;
    }
    if (kind === 'menu') {
      const choice = readChoice(text, MENU);
      if (!choice) return false;
      if (choice === 1) {
        if (placementOpen()) resumePlacement();
        else say(SAY.practice(tutor()));
      } else if (choice === 2) await run('tema');
      else if (choice === 3) {
        state.pending = 'tutor';
        say(menuText('Com quem você quer conversar?', TUTORS.map(item => `${item.name} (sotaque ${item.accent})`)));
      } else if (choice === 4) await run('evolucao');
      else if (choice === 5) say(SAY.preferences(settings));
      else say(SAY.help);
      return true;
    }
    if (kind === 'topic') {
      const choice = readChoice(text, TOPICS);
      if (!choice) return false;
      const topic = choice === 1 ? '' : TOPICS[choice - 1];
      set({ topic });
      say(SAY.topic(topic));
      return true;
    }
    if (kind === 'tutor') {
      const choice = readChoice(text, TUTORS.map(item => item.name));
      if (!choice) return false;
      set({ tutor: TUTORS[choice - 1].id });
      say(SAY.tutor(TUTORS[choice - 1]));
      return true;
    }
    return false;
  }
}
