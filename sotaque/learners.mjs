// O aluno do Sotaque: ligação do WhatsApp à pessoa da rede, preferências, resumo no perfil e apagar. O que vale é
// decidido no banco (supabase/migrations/20261215120000_go_sotaque.sql); aqui ficam o código e a leitura do texto.
import { createHash, randomInt } from 'node:crypto';

export const CONSENT_VERSION = '2026-12';

const SIGNS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE = /SOTAQUE-([23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6})(?![23456789ABCDEFGHJKMNPQRSTUVWXYZ])/i;
const hashOf = code => createHash('sha256').update(code).digest('hex');
const refusal = code => Object.assign(new Error(code), { code, status: 409 });

/** O código escrito dentro de uma mensagem, em qualquer caixa. Devolve `SOTAQUE-XXXXXX` ou null. */
export function readLinkCode(text) {
  const found = typeof text === 'string' && text.length <= 1000 ? CODE.exec(text) : null;
  return found ? 'SOTAQUE-' + found[1].toUpperCase() : null;
}

export function makeLearners({ db, now = () => new Date() }) { // now: reservado para as próximas tarefas
  return {
    readLinkCode,
    /** O código aparece só aqui, uma vez: o banco recebe o hash. */
    async startLink(personId) {
      const code = 'SOTAQUE-' + Array.from({ length: 6 }, () => SIGNS[randomInt(SIGNS.length)]).join('');
      const { expires_at } = await db.rpc('go_sotaque_link_start', { p_person: personId, p_code_hash: hashOf(code), p_consent: CONSENT_VERSION });
      return { code, expiresAt: expires_at, whatsappText: `Oi! Quero ligar meu WhatsApp ao Sotaque. Meu código é ${code}` };
    },
    async claim(phone, text) {
      const code = readLinkCode(text);
      if (!code) throw refusal('code_invalid');
      const learner = await db.rpc('go_sotaque_link_claim', { p_phone: phone, p_code_hash: hashOf(code) });
      if (learner.error) throw refusal(learner.error);
      return learner;
    },
    byPhone: phone => db.rpc('go_sotaque_learner_by_phone', { p_phone: phone }),
    unlink: personId => db.rpc('go_sotaque_unlink', { p_person: personId }),
    save: (personId, input) => db.rpc('go_sotaque_settings', { p_person: personId, p: input }),
    summary: (viewerId, handle) => db.rpc('go_sotaque_profile', { p_viewer: viewerId, p_handle: String(handle).toLowerCase() }),
    forget: personId => db.rpc('go_sotaque_forget', { p_person: personId }),
  };
}
