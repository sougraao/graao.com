// O endereço dos apps da agência (desktop e móvel): o domínio White Label dela (Configurações › Dados da empresa), que já
// abre a entrada com a marca da agência; sem ele, o endereço em que o painel está aberto.
export const appOrigin = (domain, origin) => (domain ? `https://${domain}` : String(origin || '')).replace(/\/+$/, '');

// Os links que a subconta manda aos clientes dela (assinatura, pagamento, oferta, formulário, widget, agendamento...):
// o domínio White Label da agência (c.agency.domain); sem ele, o endereço em que o painel está aberto.
export const clientOrigin = (c, origin = globalThis.location?.origin) => appOrigin(c?.agency?.domain, origin);
