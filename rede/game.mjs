// O endereço do jogo A agência, que mora fora do graao e abre num iframe (GRAAO_REDE_JOGO).
import { loopback, site } from './session.mjs';

/** O endereço pronto para o iframe, ou null quando ele falta ou não serve. */
export function gameAddress(value) {
  const url = URL.canParse(String(value || '')) ? new URL(value) : null;
  if (!url || url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback(url))) return null;
  // No endereço do próprio graao, o jogo alcançaria a sessão da pessoa.
  if ([site.origin, 'https://www.graao.com'].includes(url.origin)) return null;
  url.searchParams.set('tema', 'classico');
  return url;
}
