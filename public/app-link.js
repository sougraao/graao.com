// O endereço dos apps da agência (desktop e móvel): o domínio White Label dela (Configurações › Dados da empresa), que já
// abre a entrada com a marca da agência; sem ele, o endereço em que o painel está aberto.
export const appOrigin = (domain, origin) => (domain ? `https://${domain}` : String(origin || '')).replace(/\/+$/, '');
