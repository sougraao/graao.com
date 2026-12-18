// Registro de acesso (Marco Civil da Internet, art. 15): data, hora e IP, guardados por 6 meses no banco.
import { isIP } from 'node:net';

const HOUR = 3600_000;

export function makeAccessLog({ db, now = Date.now }) {
  const seen = new Set();
  let hour = 0, purged = -Infinity;
  const spoken = (what, problem) => console.error(`Rede social (${what}): ${problem.message}`);
  return {
    /** Uma gravação por pessoa, IP e hora nesta instância. Uma falha aqui nunca chega a quem está navegando. */
    async note(personId, ip) {
      if (!isIP(ip)) return;
      const slot = Math.floor(now() / HOUR), key = `${personId} ${ip}`;
      if (slot !== hour || seen.size > 20_000) { seen.clear(); hour = slot; }
      if (seen.has(key)) return;
      seen.add(key);
      try { await db.rpc('go_rede_access_note', { p_person: personId, p_ip: ip }); }
      catch (problem) { seen.delete(key); spoken('registro de acesso', problem); }
    },
    /** Apaga os acessos com mais de 6 meses, no máximo uma vez por dia nesta instância. Roda no cron. */
    async purgeIfDue() {
      if (now() - purged < 24 * HOUR) return;
      purged = now();
      try { await db.rpc('go_rede_access_purge'); }
      catch (problem) { spoken('limpeza dos acessos', problem); }
    },
  };
}
