// Public Live Studio routes:
// - /ao-vivo/<workspace>/<liveId>: public YouTube watch + PIX SuperChat + poll vote + showcase page
// - POST /api/live/<workspace>/<liveId>/superchat: AbacatePay checkout for a SuperChat
// - POST /api/live/<workspace>/<liveId>/vote: public poll vote
// - /overlay/<workspace>/<liveId>?secret=...: transparent OBS Browser Source
// - /api/live/overlay-state/<workspace>/<liveId>?secret=...: delta JSON state
// - /api/live/overlay-stream/<workspace>/<liveId>?secret=...: real-time SSE push
// - /api/live/overlay-audio/<workspace>/<liveId>/<fileId>?secret=...: custom audio from Mídia Drive
// - /api/live/overlay-voice/<workspace>/<liveId>/<superchatId|teste>?secret=...: the SuperChat read aloud (MP3, OpenAI)
// - /api/live/public-state/<workspace>/<liveId>?mark=...: what changed on the public page (goal, poll, ranking, feed)
// - /api/live/panel?workspace=...&mark=...: what changed in the studio's lives and SuperChats (signed-in team)
import { AGENCY_ID, accountLogo } from '../agency-model.mjs';
import { workspaceView } from '../authorization.mjs';
import { liveChanges, overlaySnapshot, publicLiveState, validOverlaySecret, voiceRequest } from '../live-model.mjs';
import { SPEECH_VOICES } from '../ui/live-data.js';
import { renderOverlayPage, renderPublicFragments, renderPublicLivePage } from '../ui/live-data.js';
import { NEXT_ROUTE } from './next-route.mjs';

const ONLY_MODES = ['alerts', 'qr', 'pinned', 'goal', 'ranking', 'poll', 'raffle', 'showcase'];

export function createLiveRoutes(deps) {
  const {
    store, ready, error, workspaceSegment, abacate, allowPurchase = () => true,
    change, payload, publicAccountPolicy, publicBase, clientBase = req => publicBase(req), publicPreview, liveBus,
    spaceId, privateSpace, workspaceAccess, liveVoice, serverless = Boolean(process.env.VERCEL)
  } = deps;

  const publicPath = new RegExp(`^/ao-vivo/${workspaceSegment}/([0-9a-f-]{36})/?$`);
  const superchatApiPath = new RegExp(`^/api/live/${workspaceSegment}/([0-9a-f-]{36})/superchat$`);
  const voteApiPath = new RegExp(`^/api/live/${workspaceSegment}/([0-9a-f-]{36})/vote$`);
  const overlayPath = new RegExp(`^/overlay/${workspaceSegment}/([0-9a-f-]{36})/?$`);
  const overlayStatePath = new RegExp(`^/api/live/overlay-state/${workspaceSegment}/([0-9a-f-]{36})$`);
  const overlayStreamPath = new RegExp(`^/api/live/overlay-stream/${workspaceSegment}/([0-9a-f-]{36})$`);
  const overlayVoicePath = new RegExp(`^/api/live/overlay-voice/${workspaceSegment}/([0-9a-f-]{36})/([0-9a-f-]{36}|teste)$`);
  const publicStatePath = new RegExp(`^/api/live/public-state/${workspaceSegment}/([0-9a-f-]{36})$`);
  const overlayAudioPath = new RegExp(`^/api/live/overlay-audio/${workspaceSegment}/([0-9a-f-]{36})/([0-9a-f-]{36})$`);

  const publicCsp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: https:; frame-src https://www.youtube.com https://www.youtube-nocookie.com; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
  const overlayCsp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: https:; media-src 'self' data: https: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors *";

  async function loadAuthorizedOverlay(workspace, liveId, url) {
    await publicAccountPolicy(workspace, false, 'lives');
    const state = await store.load(workspace);
    const live = state.liveSessions?.find(row => row.id === liveId);
    if (!live) throw error('Live não encontrada.', 404);
    if (!validOverlaySecret(live, url.searchParams.get('secret'))) throw error('Chave do overlay inválida.', 403);
    return { state, live };
  }

  return async function liveRoutes({ req, res, p, method, url, json, id }) {
    if (p === '/api/live/panel' && method === 'GET') {
      await ready;
      if (!spaceId?.test(id) && !privateSpace?.test(id)) throw error('Subconta não encontrada.', 404);
      const who = await workspaceAccess(req, res, id, { modules: ['lives'], support: true });
      const view = workspaceView(who, await store.load(id));
      return json(liveChanges(view.state, url.searchParams.get('mark') || ''));
    }

    const pubState = p.match(publicStatePath);
    if (pubState && method === 'GET') {
      await ready;
      const [, workspace, liveId] = pubState;
      await publicAccountPolicy(workspace, false, 'lives');
      const state = await store.load(workspace);
      const live = state.liveSessions?.find(row => row.id === liveId);
      if (!live?.active) throw error('Esta live não está disponível.', 404);
      const snap = publicLiveState(state, liveId, { base: await clientBase(req, workspace, state), workspace });
      const mark = String(url.searchParams.get('mark') || '');
      res.setHeader?.('Cache-Control', 'no-store');
      return json(mark && mark === snap.mark ? { mark, unchanged: true } : { ...snap, html: renderPublicFragments(snap, live.color) });
    }

    const pub = p.match(publicPath);
    if (pub && (method === 'GET' || method === 'HEAD')) {
      await ready;
      const [, workspace, liveId] = pub;
      await publicAccountPolicy(workspace, false, 'lives');
      const state = await store.load(workspace);
      const live = state.liveSessions?.find(row => row.id === liveId);
      const preview = await publicPreview(req, res, url, workspace);
      if (!live || (!live.active && !preview)) throw error('Esta live não está disponível.', 404);
      const agencyId = state.agencyId || AGENCY_ID;
      const abacateReady = await abacate.connected(agencyId, workspace);
      const status = ['pago', 'voltou'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : '';
      const superchats = (state.liveSuperchats || []).filter(row => row.liveId === live.id);
      const snapshot = overlaySnapshot(state, liveId, { base: await clientBase(req, workspace, state), workspace });
      const view = publicLiveState(state, liveId, { base: await clientBase(req, workspace, state), workspace });
      const brand = { name: state.profile?.name || '', logo: accountLogo(state) };
      const html = renderPublicLivePage(live, superchats, { workspace, abacateReady, status, snapshot, view, brand });
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Content-Security-Policy': publicCsp
      });
      return res.end(method === 'HEAD' ? undefined : html);
    }

    const scApi = p.match(superchatApiPath);
    if (scApi) {
      await ready;
      if (method !== 'POST') throw error('Method not allowed.', 405);
      const [, workspace, liveId] = scApi;
      const ip = String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim().slice(0, 64);
      if (!allowPurchase(ip)) throw error('Muitas tentativas a partir desta conexão. Aguarde alguns minutos.', 429);
      const input = await payload(req);
      await publicAccountPolicy(workspace, true, 'lives');
      const current = await store.load(workspace);
      const agencyId = current.agencyId || AGENCY_ID;
      if (!(await abacate.connected(agencyId, workspace))) {
        throw error('O pagamento PIX desta subconta ainda não está conectado.', 409);
      }
      const created = await change(workspace, {
        type: 'live-superchat-checkout',
        id: liveId,
        data: { name: input.name, email: input.email, amount: input.amount, message: input.message }
      });
      const origin = publicBase(req);
      const back = `${await clientBase(req, workspace)}/ao-vivo/${encodeURIComponent(workspace)}/${encodeURIComponent(liveId)}`;
      const payment = await abacate.chargeInvoice(agencyId, workspace, created.id.invoiceId, origin, {
        returnUrl: `${back}?status=voltou`,
        completionUrl: `${back}?status=pago`
      });
      return json({ payUrl: payment.url, superchatId: created.id.superchatId }, 201);
    }

    const voteApi = p.match(voteApiPath);
    if (voteApi) {
      await ready;
      if (method !== 'POST') throw error('Method not allowed.', 405);
      const [, workspace, liveId] = voteApi;
      const ip = String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim().slice(0, 64);
      if (!allowPurchase(ip)) throw error('Muitos votos seguidos a partir desta conexão.', 429);
      const input = await payload(req);
      await publicAccountPolicy(workspace, true, 'lives');
      const result = await change(workspace, {
        type: 'live-poll-vote',
        id: liveId,
        data: { liveId, optionId: input.optionId }
      });
      const snap = overlaySnapshot(result.state, liveId, { base: await clientBase(req, workspace, result.state), workspace });
      return json({ ok: true, poll: snap?.poll || null });
    }

    const ovVoice = p.match(overlayVoicePath);
    if (ovVoice && (method === 'GET' || method === 'HEAD')) {
      await ready;
      const [, workspace, liveId, superchatId] = ovVoice;
      const { state } = await loadAuthorizedOverlay(workspace, liveId, url);
      const { live, tts, text } = voiceRequest(state, liveId, superchatId);
      // The editor's sample may try another voice before saving; a real SuperChat always uses the saved one.
      const asked = String(url.searchParams.get('voice') || '');
      const voice = superchatId === 'teste' && SPEECH_VOICES.some(([id]) => id === asked) ? asked : tts.voice;
      const audio = await liveVoice(workspace, state, live, { text, voice });
      res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': audio.length, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
      return res.end(method === 'HEAD' ? undefined : audio);
    }

    const ovAudio = p.match(overlayAudioPath);
    if (ovAudio && (method === 'GET' || method === 'HEAD')) {
      await ready;
      const [, workspace, liveId, fileId] = ovAudio;
      const { state } = await loadAuthorizedOverlay(workspace, liveId, url);
      const file = state.files?.find(row => row.id === fileId && !row.trashedAt);
      const match = typeof file?.data === 'string' ? file.data.match(/^data:(audio\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i) : null;
      if (!match) throw error('Áudio não encontrado.', 404);
      const bytes = Buffer.from(match[2], 'base64');
      res.writeHead(200, {
        'Content-Type': match[1],
        'Content-Length': bytes.length,
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff'
      });
      return res.end(method === 'HEAD' ? undefined : bytes);
    }

    const overlay = p.match(overlayPath);
    if (overlay && (method === 'GET' || method === 'HEAD')) {
      await ready;
      const [, workspace, liveId] = overlay;
      const { state } = await loadAuthorizedOverlay(workspace, liveId, url);
      const snapshot = overlaySnapshot(state, liveId, { base: await clientBase(req, workspace, state), workspace });
      const onlyParam = String(url.searchParams.get('only') || '');
      const only = ONLY_MODES.includes(onlyParam) ? onlyParam : '';
      const html = renderOverlayPage(snapshot, {
        workspace,
        liveId,
        secret: String(url.searchParams.get('secret') || ''),
        only,
        preview: url.searchParams.get('preview') === '1',
        // Serverless instances do not share the change bus: there the overlay asks every few seconds instead.
        stream: !serverless
      });
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': overlayCsp
      });
      return res.end(method === 'HEAD' ? undefined : html);
    }

    const ovState = p.match(overlayStatePath);
    if (ovState && method === 'GET') {
      await ready;
      const [, workspace, liveId] = ovState;
      const { state } = await loadAuthorizedOverlay(workspace, liveId, url);
      const snapshot = overlaySnapshot(state, liveId, { base: await clientBase(req, workspace, state), workspace });
      const mark = String(url.searchParams.get('mark') || '');
      if (mark && mark === snapshot.mark) return json({ mark, unchanged: true });
      return json(snapshot);
    }

    const ovStream = p.match(overlayStreamPath);
    if (ovStream && method === 'GET') {
      await ready;
      const [, workspace, liveId] = ovStream;
      const { state } = await loadAuthorizedOverlay(workspace, liveId, url);
      const base = await clientBase(req, workspace, state);
      let lastMark = '';
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      const push = nextState => {
        const snap = overlaySnapshot(nextState, liveId, { base, workspace });
        if (!snap || snap.mark === lastMark) return;
        lastMark = snap.mark;
        res.write(`data: ${JSON.stringify(snap)}\n\n`);
      };
      push(state);
      const onChange = async () => {
        try { push(await store.load(workspace)); } catch { /* ignore transient load error */ }
      };
      const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 15000);
      ping.unref?.();
      const cleanup = () => {
        clearInterval(ping);
        liveBus?.off(`ws:${workspace}`, onChange);
        liveBus?.off('close', closeStream);
      };
      const closeStream = () => {
        cleanup();
        if (!res.writableEnded) res.end();
      };
      liveBus?.on(`ws:${workspace}`, onChange);
      liveBus?.on('close', closeStream);
      req.on('close', cleanup);
      res.on('close', cleanup);
      return;
    }

    return NEXT_ROUTE;
  };
}
