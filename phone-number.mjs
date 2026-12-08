// Telefone no formato E.164, usado por quem ainda compara ou guarda números (WhatsApp, registro de ligação).

/** E.164 for Brazil by default: "(11) 99999-0000" → +5511999990000. '' when it does not look like a phone. */
export function e164(value, country = '55') {
  const raw = String(value ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : '';
  if (digits.startsWith('00')) return digits.length >= 10 ? `+${digits.slice(2)}` : '';
  if (digits.length === 10 || digits.length === 11) return `+${country}${digits}`;
  if (digits.length >= 12 && digits.length <= 15) return `+${digits}`;
  return '';
}
