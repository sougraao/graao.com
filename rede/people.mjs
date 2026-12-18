// A pessoa da rede social: cadastro, idade, perfil e conta. O que pode ser gravado é decidido aqui; a gravação é em rede/db.mjs.
import { randomInt } from 'node:crypto';
import { readCode } from './invites.mjs';

export const TERMS_VERSION = '2026-12';
export const MIN_AGE = 18;

const HANDLE = /^[a-z][a-z0-9_.]{2,29}$/;
const reserved = new Set(['admin', 'graao', 'gestor', 'suporte', 'equipe', 'ajuda', 'oficial', 'moderacao', 'orkut']);
const relations = new Set(['solteiro', 'namorando', 'casado', 'outro']);
const audiences = new Set(['network', 'friends', 'me']);

export const refusal = (message, status = 400, code = '') => Object.assign(new Error(message), { status, code, rede: true });
const refusals = {
  handle_taken: ['Este nome de usuário já está em uso.', 409],
  invite_required: ['O graao é só para quem recebe convite. Peça o seu a quem já está na rede.', 403],
  invite_invalid: ['Este convite não vale mais. Peça outro a quem convidou você.', 404],
  invite_used: ['Este convite já foi usado.', 409],
  suspended: ['Sua conta está suspensa. Para pedir revisão, escreva para o suporte.', 403],
};
export const refusalOf = code => refusal(...refusals[code], code);

const text = (value, limit) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit).trim() : '';
const paragraph = (value, limit) => typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim().slice(0, limit).trim() : '';
const today = now => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/** Anos completos hoje em São Paulo. @param {string} birthDate AAAA-MM-DD @param {Date} now */
export function ageOn(birthDate, now) {
  const day = today(now);
  return Number(day.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (day.slice(5) < birthDate.slice(5) ? 1 : 0);
}

function cleanName(value) {
  const name = text(value, 80);
  if (!name) throw refusal('Escreva o seu nome.', 400, 'name');
  return name;
}

function cleanBirthDate(value, now) {
  const exists = typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value)
    && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
  const age = exists ? ageOn(value, now) : -1;
  if (age < 0 || age > 120) throw refusal('Confira a data de nascimento.', 400, 'birth_date');
  if (age < MIN_AGE) throw refusal('A rede social do graao é para maiores de 18 anos.', 403, 'underage');
  return value;
}

const isReserved = handle => reserved.has(handle.replace(/[._]/g, ''));

export function cleanHandle(value) {
  const handle = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!HANDLE.test(handle)) throw refusal('Escolha um nome de usuário de 3 a 30 letras, números, ponto ou sublinhado, começando por letra.', 400, 'handle');
  if (isReserved(handle)) throw refusal('Este nome de usuário não está disponível.', 400, 'handle');
  return handle;
}

export function cleanRegistration(input, now) {
  const result = { name: cleanName(input?.name), handle: cleanHandle(input?.handle), birth_date: cleanBirthDate(input?.birthDate, now), terms_version: TERMS_VERSION };
  if (input.acceptTerms !== true) throw refusal('Aceite os termos para continuar.', 400, 'terms');
  return result;
}

/** Um nome de usuário válido a partir do nome da pessoa. Pode já estar em uso: quem responde é o banco. */
export function suggestHandle(name) {
  const handle = String(name ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '.').replace(/^[^a-z]+/, '').slice(0, 30).replace(/\.+$/, '');
  return HANDLE.test(handle) && !isReserved(handle) ? handle : (/^[a-z]/.test(handle) ? handle : 'pessoa').slice(0, 25) + randomInt(1000, 10000);
}

const filled = entries => Object.fromEntries(Object.entries(entries).filter(([, value]) => value.length));

export function cleanProfile(input) {
  const { social = {}, profissional = {}, pessoal = {} } = input?.about || {};
  const interests = Array.isArray(social?.interesses) ? social.interesses : [];
  const about = {
    social: filled({
      sobre: paragraph(social?.sobre, 2000),
      relacionamento: relations.has(social?.relacionamento) ? social.relacionamento : '',
      interesses: [...new Set(interests.map(item => text(item, 30)).filter(Boolean))].slice(0, 10),
    }),
    profissional: filled({ ocupacao: text(profissional?.ocupacao, 60), empresa: text(profissional?.empresa, 80), formacao: text(profissional?.formacao, 120) }),
    pessoal: filled({ gosto: paragraph(pessoal?.gosto, 500), nao_gosto: paragraph(pessoal?.nao_gosto, 500) }),
  };
  return {
    name: cleanName(input?.name),
    headline: text(input?.headline, 120),
    city: text(input?.city, 60),
    about: Object.fromEntries(Object.entries(about).filter(([, part]) => Object.keys(part).length)),
    privacy: Object.fromEntries(['profissional', 'pessoal', 'birthday'].filter(key => audiences.has(input?.privacy?.[key])).map(key => [key, input.privacy[key]])),
  };
}

export function makePeople({ db, open = false, now = () => new Date() }) {
  async function of(authId) {
    const person = await db.rpc('go_rede_person_by_auth', { p_auth: authId });
    if (!person) return { person: null, state: 'new' };
    if (person.status !== 'active') return { person, state: 'suspended' };
    return { person, state: person.terms_version === TERMS_VERSION ? 'ready' : 'terms' };
  }
  const update = (id, p) => db.rpc('go_rede_person_update', { p_id: id, p });

  return {
    of,
    async register(authId, input, code) {
      const { person, state } = await of(authId);
      if (state === 'suspended') throw refusalOf('suspended');
      if (state === 'ready') return person;
      if (state === 'terms') {
        if (input?.acceptTerms !== true) throw refusal('Aceite os termos para continuar.', 400, 'terms');
        return update(person.id, { terms_version: TERMS_VERSION });
      }
      const p = cleanRegistration(input, now());
      const invite = readCode(code);
      if (code && !invite) throw refusalOf('invite_invalid');
      try { return await db.rpc('go_rede_person_create', { p_auth: authId, p, p_code: invite, p_open: open }); }
      catch (error) {
        if (error.code === 'already_registered') return (await of(authId)).person;
        throw refusals[error.code] ? refusalOf(error.code) : error;
      }
    },
    save: (personId, input) => update(personId, cleanProfile(input)),
    setPhoto: (personId, path) => update(personId, { photo: path }),
    view: (viewerId, handle) => db.rpc('go_rede_person_view', { p_viewer: viewerId, p_handle: String(handle).toLowerCase() }),
    async isFree(handle) {
      return !(await db.rpc('go_rede_handle_taken', { p_handle: cleanHandle(handle) }));
    },
    /** Só dados da própria pessoa: de quem ela convidou sai a data, não o nome. */
    async exportOf(person, email) {
      const [access, invites] = await Promise.all([
        db.rpc('go_rede_access_of', { p_person: person.id }), db.rpc('go_rede_invites_of', { p_person: person.id }),
      ]);
      return {
        geradoEm: now().toISOString(),
        conta: { email, nomeDeUsuario: person.handle, nascimento: person.birth_date, criadaEm: person.created_at, daFundacao: person.founder },
        perfil: { nome: person.name, foto: person.photo, frase: person.headline, cidade: person.city, sobre: person.about, privacidade: person.privacy },
        termos: { versao: person.terms_version, aceitosEm: person.terms_at },
        convites: invites.map(invite => ({ codigo: invite.code, usadoEm: invite.used_at })),
        acessos: access,
      };
    },
    remove: person => db.rpc('go_rede_person_delete', { p_id: person.id }),
  };
}
