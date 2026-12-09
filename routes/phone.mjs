// Telefone: a telefonia saiu do graao. Qualquer /api/phone/* (inclusive os webhooks antigos da Twilio) responde 410.
import { NEXT_ROUTE } from './next-route.mjs';

export function createPhoneRoutes() {
  return async function phoneRoutes({ p, json }) {
    if (p.startsWith('/api/phone/')) return json({ error: 'As ligações saíram do graao.' }, 410);
    return NEXT_ROUTE;
  };
}
