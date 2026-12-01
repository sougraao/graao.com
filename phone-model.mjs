// Ligações registradas (Registrar ligação, ação manual e as antigas da Twilio, que continuam no estado): os rótulos de
// resultado e o relatório. A telefonia saiu do graao; nada aqui liga, grava ou consulta números.

export const callStatusLabels = { ringing: 'tocando', 'in-progress': 'em andamento', answered: 'atendida', missed: 'não atendida', voicemail: 'caixa postal', busy: 'ocupado', failed: 'falhou' };

export function callReport(s, { from = '', to = '', direction = '' } = {}) {
  const rows = (s.calls || []).filter(row => (!from || String(row.created) >= from) && (!to || String(row.created).slice(0, 10) <= to) && (!direction || row.direction === direction))
    .sort((a, b) => String(b.created).localeCompare(String(a.created)));
  const answered = rows.filter(row => row.status === 'answered');
  const talk = answered.reduce((sum, row) => sum + (row.duration || 0), 0);
  return {
    rows, total: rows.length, inbound: rows.filter(row => row.direction === 'inbound').length, outbound: rows.filter(row => row.direction === 'outbound').length,
    answered: answered.length, missed: rows.filter(row => ['missed', 'busy', 'failed'].includes(row.status)).length, voicemail: rows.filter(row => row.status === 'voicemail').length,
    average: answered.length ? Math.round(talk / answered.length) : 0, minutes: Math.ceil(rows.reduce((sum, row) => sum + (row.duration || 0), 0) / 60)
  };
}
