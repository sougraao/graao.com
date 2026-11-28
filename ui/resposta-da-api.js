// Lê o corpo de uma resposta da API do graao. As rotas sempre respondem JSON, mas quem está na frente delas
// (a Vercel quando a função passa do tempo, um proxy, uma queda) devolve uma página HTML. Antes, response.json()
// estourava com "Unexpected token '<', "<!DOCTYPE"... is not valid JSON"; agora vira um aviso que dá para entender.
export const SERVER_PAGE_ERROR = 'O servidor não respondeu a tempo ou ficou fora do ar. Tente de novo em instantes.';

export async function responseData(response) {
  const text = await response.text();
  if (!text) return {};
  try { return JSON.parse(text); }
  catch { return { error: SERVER_PAGE_ERROR, code: 'NOT_JSON' }; }
}
