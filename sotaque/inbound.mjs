// A mensagem recebida pelo webhook do WuzAPI ({ type: 'Message', event: { Info, Message } }), reduzida ao que o
// Sotaque usa: texto, áudio (com os dados para baixar) ou "outra coisa". Grupo, status, canal, mensagem do próprio
// número e eventos que não são conversa (reação, edição, apagar, enquete) voltam com ignore: true.

// Campos que o WuzAPI pede para baixar a mídia de novo (/chat/downloadaudio). O nome muda entre versões.
const DOWNLOAD_FIELDS = [['URL', 'url'], ['DirectPath', 'directPath'], ['MediaKey', 'mediaKey'], ['Mimetype', 'mimetype'],
  ['FileEncSHA256', 'fileEncSHA256'], ['FileSHA256', 'fileSHA256'], ['FileLength', 'fileLength']];
const OTHER = ['imageMessage', 'videoMessage', 'ptvMessage', 'stickerMessage', 'documentMessage', 'locationMessage',
  'liveLocationMessage', 'contactMessage', 'contactsArrayMessage', 'lottieStickerMessage'];

function unwrap(message, depth = 0) {
  if (!message || typeof message !== 'object' || depth > 4) return null;
  const inner = message.ephemeralMessage?.message || message.viewOnceMessage?.message || message.viewOnceMessageV2?.message
    || message.viewOnceMessageV2Extension?.message || message.documentWithCaptionMessage?.message;
  return inner ? unwrap(inner, depth + 1) : message;
}

const jidUser = jid => String(jid || '').replace(/@.*$/, '').replace(/:.*$/, '');

/** O número como o WhatsApp entrega (só dígitos, com ou sem o nono dígito). Sem número, o LID inteiro. */
function senderOf(info) {
  const jids = [info.Sender, info.SenderAlt, info.Chat].map(value => String(value || '')).filter(Boolean);
  const phone = jids.find(value => /@s\.whatsapp\.net$/i.test(value));
  if (phone && /^\d{8,15}$/.test(jidUser(phone))) return jidUser(phone);
  const lid = jids.find(value => /@lid$/i.test(value));
  return lid && /^\d+$/.test(jidUser(lid)) ? `${jidUser(lid)}@lid` : '';
}

function mediaOf(part) {
  const media = {};
  for (const [key, field] of DOWNLOAD_FIELDS) {
    const value = part[key] ?? part[field];
    if (value === undefined || value === null || value === '') continue;
    media[key] = key === 'FileLength' ? Number(value?.low ?? value) || 0 : String(value).slice(0, 2000);
  }
  return media.MediaKey && (media.URL || media.DirectPath) ? media : null;
}

/** @returns {{ waId, from, kind: 'text'|'audio'|'other', text, media, seconds, ignore } | null} */
export function readInbound(body) {
  if (!body || typeof body !== 'object' || body.type !== 'Message') return null;
  const event = body.event || {};
  const info = event.Info || {};
  const waId = String(info.ID || '').slice(0, 128);
  if (!waId) return null;
  const chat = String(info.Chat || '');
  const from = senderOf(info);
  const base = { waId, from, kind: 'other', text: '', media: null, seconds: 0, ignore: true };
  if (info.IsFromMe || info.IsGroup || !from || /@(g\.us|broadcast|newsletter)$/i.test(chat)) return base;

  const message = unwrap(event.Message);
  if (!message) return base;
  const text = message.conversation || message.extendedTextMessage?.text || message.buttonsResponseMessage?.selectedDisplayText
    || message.listResponseMessage?.title || message.templateButtonReplyMessage?.selectedDisplayText || '';
  if (text) return { ...base, kind: 'text', text: String(text).slice(0, 4000), ignore: false };
  if (message.audioMessage) {
    const part = message.audioMessage;
    return { ...base, kind: 'audio', media: mediaOf(part), seconds: Math.max(0, Math.round(Number(part.seconds) || 0)), ignore: false };
  }
  if (OTHER.some(key => message[key])) return { ...base, ignore: false };
  return base; // reação, edição, apagar, voto, distribuição de chave…
}
