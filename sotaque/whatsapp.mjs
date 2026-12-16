// O WuzAPI da instância do Sotaque, pela rede interna do Docker. Só o que o worker usa: baixar o áudio recebido,
// mandar texto, nota de voz e imagem, e saber se a sessão está conectada.
//
// Cada envio devolve { ok, id, uncertain }. uncertain: o pedido pode ter saído (tempo esgotado, conexão caída no meio,
// resposta ilegível ou erro 5xx no envio). O worker nunca repete um envio incerto. Recusa certa, que volta para a fila,
// é só a que garante que nada saiu: não conectou, 4xx, ou o WuzAPI sem sessão do WhatsApp.
const NEVER_CONNECTED = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH']);
const NO_SESSION = /no session|not connected|not logged/i;
const fail = (message, status) => Object.assign(new Error(message), { status });

export function createSotaqueWhatsApp({ baseUrl, token, request = fetch, timeoutMs = 30000 }) {
  if (!baseUrl || !token) throw new Error('Sotaque: defina WUZAPI_BASE_URL e SOTAQUE_WUZAPI_TOKEN.');
  const base = String(baseUrl).replace(/\/+$/, '');
  const call = (path, body, method = 'POST') => request(`${base}${path}`, {
    method, headers: { token, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = async response => { try { return await response.json(); } catch { return undefined; } };
  const dataOf = body => (body && typeof body === 'object' && 'data' in body ? body.data : body);

  async function send(path, body) {
    let response;
    try { response = await call(path, body); }
    catch (error) {
      return { ok: false, id: '', uncertain: !NEVER_CONNECTED.has(error?.cause?.code || error?.code) };
    }
    const answer = await json(response);
    if (answer === undefined) return { ok: false, id: '', uncertain: response.ok || response.status >= 500 };
    if (response.status >= 500) return { ok: false, id: '', uncertain: !NO_SESSION.test(String(answer?.error || '')) };
    if (!response.ok || answer?.success === false) return { ok: false, id: '', uncertain: false };
    const data = dataOf(answer);
    return { ok: true, id: String(data?.Id || data?.id || '').slice(0, 128), uncertain: false };
  }

  return {
    /** Os bytes do áudio recebido. Arquivo que o WhatsApp não tem mais: erro com status 404. */
    async download(media) {
      if (!media?.MediaKey) throw fail('Áudio sem dados de download.', 404);
      let response;
      try { response = await call('/chat/downloadaudio', media); }
      catch { throw fail('O WhatsApp não respondeu ao baixar o áudio.', 502); }
      const data = dataOf(await json(response));
      const found = String(data?.Data || '').match(/^data:([^;,]*)(?:;[^,]*)?;base64,(.*)$/s);
      if (!found) throw fail('O WhatsApp não entregou o áudio.', response.status > 500 ? 502 : 404);
      return { bytes: Buffer.from(found[2], 'base64'), mime: String(data.Mimetype || found[1] || 'audio/ogg').split(';')[0].trim().toLowerCase() };
    },
    sendText: (to, text) => send('/chat/send/text', { Phone: to, Body: text }),
    /** Nota de voz em ogg/opus, o formato que o WhatsApp toca como áudio gravado. */
    sendAudio: (to, bytes, mime = 'audio/ogg') => send('/chat/send/audio', { Phone: to, Audio: `data:${mime};base64,${Buffer.from(bytes).toString('base64')}` }),
    sendImage: (to, bytes, caption = '') => send('/chat/send/image', { Phone: to, Image: `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`, Caption: caption }),
    /** 'online' quando a sessão está conectada e logada; 'offline' em qualquer outro caso. */
    async status() {
      try {
        const response = await call('/session/status', undefined, 'GET');
        const data = dataOf(await json(response)) || {};
        const yes = value => value === true || value?.Bool === true;
        return response.ok && yes(data.Connected ?? data.connected) && yes(data.LoggedIn ?? data.loggedIn) ? 'online' : 'offline';
      } catch { return 'offline'; }
    },
  };
}
