// O envio de e-mail do portal do cliente, simulado para os prints: guarda as mensagens e devolve o caminho do link de
// acesso da última. Só o link que chega ao e-mail do membro liga a conta única (perfil e Minhas comunidades); o link
// que a equipe copia não liga.
export function correioSimulado() {
  const enviados = [];
  return {
    opcoes: {
      mailKey: 're_demo_simulado', from: 'portal@exemplo.test', publicOrigin: 'https://portal.exemplo.test',
      request: async (url, init) => { enviados.push(JSON.parse(init.body)); return Response.json({ id: 'email-simulado' }); }
    },
    ultimoLink: () => enviados.at(-1)?.text.match(/\/portal\/[^\s#]+#access=[\w-]{43}/)?.[0] || ''
  };
}
