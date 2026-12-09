// Avisos no celular de uma pessoa da equipe: a vez numa demanda, menções nos comentários da Produção e no Chat interno.
// O aparelho fica no documento da agência (/api/production/push), por pessoa, e vale para todas as subcontas: ligar em
// Minhas demandas ou no Chat interno é a mesma inscrição. `api(path, body?)` é o pedido autenticado da tela.

export const pushReady = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window;

/** 'unsupported' (navegador sem avisos), 'on' (este aparelho recebe os avisos desta pessoa) ou 'off'. */
export async function personPushState(api) {
  if (!pushReady()) return 'unsupported';
  try {
    const reg = await navigator.serviceWorker.getRegistration('/push/');
    const sub = await reg?.pushManager.getSubscription();
    return sub ? ((await api('/api/production/push', { action: 'status', endpoint: sub.endpoint })).on ? 'on' : 'off') : 'off';
  } catch { return 'off'; }
}

export async function personPushOn(api) {
  const { key } = await api('/api/push/key');
  if (!key) throw Error('Os avisos ainda não foram configurados no servidor (WEB_PUSH_PUBLIC_KEY).');
  if (await Notification.requestPermission() !== 'granted') throw Error('Permita as notificações nas configurações do navegador.');
  const reg = await navigator.serviceWorker.register('/push/sw.js', { scope: '/push/' });
  const raw = atob((key + '='.repeat((4 - key.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, ch => ch.charCodeAt(0)) });
  await api('/api/production/push', { action: 'subscribe', subscription: sub.toJSON(), app: 'graao' });
  return 'on';
}

export async function personPushOff(api) {
  const reg = await navigator.serviceWorker.getRegistration('/push/');
  const sub = await reg?.pushManager.getSubscription();
  // A inscrição do navegador fica: o mesmo aparelho pode receber outros avisos do graao.
  if (sub) await api('/api/production/push', { action: 'unsubscribe', endpoint: sub.endpoint });
  return 'off';
}
