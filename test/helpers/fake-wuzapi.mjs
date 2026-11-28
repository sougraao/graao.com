import { createHash } from 'node:crypto';

export const ADMIN_TOKEN = 'wuz-admin-token-super-secret';
export const QR = 'data:image/png;base64,' + Buffer.from('fake-wuzapi-qr').toString('base64');
/** O token que o graao deriva para a instância (whatsapp.mjs). */
export const tokenFor = (name, admin = ADMIN_TOKEN) => createHash('sha256').update(`graao:wuzapi:v1:${admin}:${name}`).digest('hex');

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const ok = data => json({ code: 200, data, success: true });
const err = (status, error) => json({ code: status, error, success: false }, status);

let messageSeq = 0;
/** O corpo que o WuzAPI manda ao webhook para uma mensagem recebida (WEBHOOK_FORMAT=json). */
export function wuzMessage(from, message, { pushName = 'Cliente', id = `MSG${++messageSeq}`, alt = '', fromMe = false, chat = '', viewOnce = false, at = Date.now(), pollVote = null } = {}) {
  const group = /@g\.us$/.test(chat || from);
  return {
    type: 'Message', token: 'x', userID: '1', instanceName: 'graao_demo',
    event: {
      Info: { Chat: chat || from, Sender: from, ...(alt ? { SenderAlt: alt } : {}), IsFromMe: fromMe, IsGroup: group, ID: id, PushName: pushName, Timestamp: new Date(at).toISOString() },
      Message: message, IsViewOnce: viewOnce
    },
    ...(pollVote ? { pollVote: { pollCreationMsgID: 'POLL1', selectedOptions: pollVote } } : {})
  };
}

// WuzAPI falso: só o que o graao usa. Instâncias por nome; cada uma responde ao próprio token.
export function fakeWuzapi() {
  const calls = [];
  const media = new Map(); // MediaKey -> { mimetype, base64 } ou { timeout: true }, para /chat/download*
  const instances = new Map(); // name -> { id, token, state: close|connecting|open, jid, webhook, events[], pairing, groups[] }
  let seq = 0;
  async function request(url, init = {}) {
    const u = new URL(url);
    const method = init.method || 'GET';
    const body = init.body ? JSON.parse(init.body) : null;
    const headers = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    calls.push({ path: u.pathname, search: u.search, method, headers, body });
    const path = u.pathname;
    if (path === '/health') return json({ status: 'ok', version: '1.1.1', total_users: instances.size });

    if (path.startsWith('/admin/')) {
      if (headers.authorization !== ADMIN_TOKEN) return err(401, 'unauthorized');
      if (path === '/admin/users' && method === 'GET') {
        return ok([...instances].map(([name, inst]) => ({ id: inst.id, name, token: inst.token, webhook: inst.webhook || '', jid: inst.jid, connected: inst.state === 'open', events: inst.events.join(',') })));
      }
      if (path === '/admin/users' && method === 'POST') {
        const id = String(++seq);
        instances.set(body.name, { id, token: body.token, state: 'close', jid: '', webhook: body.webhook || null, events: String(body.events || '').split(',').filter(Boolean), pairing: '', groups: [] });
        return ok({ id });
      }
      const match = path.match(/^\/admin\/users\/([^/]+)(\/full)?$/);
      const entry = match && [...instances].find(([, inst]) => inst.id === match[1]);
      if (!entry) return err(404, 'user not found');
      if (method === 'PUT') { if (body.token) entry[1].token = body.token; return ok({ id: entry[1].id }); }
      if (method === 'DELETE') { instances.delete(entry[0]); return ok({ Details: 'User deleted' }); }
      return new Response('Not found', { status: 404 });
    }

    const found = [...instances].find(([, inst]) => inst.token === headers.token);
    if (!found) return err(401, 'unauthorized');
    const [name, inst] = found;
    const sent = prefix => inst.state !== 'open' ? err(500, 'no session') : ok({ Details: 'Sent', Timestamp: Math.floor(Date.now() / 1000), Id: `${prefix}${calls.length}` });

    if (path === '/session/connect' && method === 'POST') {
      if (inst.state === 'open') return err(409, 'already connected');
      if (Array.isArray(body?.Subscribe) && body.Subscribe.length) inst.events = body.Subscribe;
      if (inst.state === 'close') inst.state = 'connecting';
      return ok({ details: 'Connected!', events: inst.events.join(','), jid: inst.jid, webhook: inst.webhook || '' });
    }
    if (path === '/session/status') {
      return ok({ id: inst.id, name, connected: inst.state !== 'close', loggedIn: inst.state === 'open', jid: inst.jid, qrcode: inst.state === 'connecting' && !inst.pairing ? QR : '' });
    }
    if (path === '/session/qr') {
      if (inst.state === 'close') return err(500, 'not connected');
      if (inst.state === 'open') return err(500, 'already logged in');
      return ok({ QRCode: QR });
    }
    if (path === '/session/pairphone' && method === 'POST') {
      if (inst.state === 'close') return err(500, 'no session');
      inst.pairing = 'WZYX-1234';
      return ok({ LinkingCode: inst.pairing });
    }
    if (path === '/session/logout' && method === 'POST') {
      inst.state = 'close'; inst.jid = ''; inst.pairing = '';
      return ok({ Details: 'Logged out' });
    }
    if (path === '/session/disconnect' && method === 'POST') return ok({ Details: 'Disconnected' });
    if (path === '/webhook' && method === 'GET') return ok({ webhook: inst.webhook || '', subscribe: inst.events });
    if (path === '/webhook' && method === 'POST') {
      inst.webhook = body.webhookurl;
      if (Array.isArray(body.events) && body.events.length) inst.events = body.events;
      return ok({ webhook: inst.webhook, events: inst.events });
    }
    if (path === '/user/check' && method === 'POST') return inst.state === 'open' ? ok({ Users: body.Phone.map(p => ({ Query: p, IsInWhatsapp: true })) }) : err(500, 'no session');
    if (path === '/group/list') return inst.state === 'open' ? ok({ Groups: inst.groups }) : err(500, 'no session');
    if (path === '/chat/send/text' && method === 'POST') return sent('WUZ');
    if (['/chat/send/image', '/chat/send/video', '/chat/send/audio', '/chat/send/document'].includes(path) && method === 'POST') return sent('WUZM');
    if (['/chat/send/buttons', '/chat/send/list', '/chat/send/poll'].includes(path) && method === 'POST') return sent('WUZI');
    if (path === '/chat/presence' && method === 'POST') return inst.state === 'open' ? ok({ Details: 'Chat presence set successfully' }) : err(500, 'no session');
    if (path.startsWith('/chat/download') && method === 'POST') {
      const file = media.get(body.MediaKey);
      if (file?.timeout) throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
      if (!file) return err(500, 'failed to download media: 404');
      return ok({ Mimetype: file.mimetype, Data: `data:${file.mimetype};base64,${file.base64}` });
    }
    return new Response('Not found', { status: 404 });
  }
  const markOpen = (name, phone) => Object.assign(instances.get(name), { state: 'open', jid: `${phone}@s.whatsapp.net`, pairing: '' });
  return { request, calls, instances, media, markOpen };
}
