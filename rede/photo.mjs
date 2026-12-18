// A foto de perfil: conferida pelos bytes. Usada pela rede social e pelo perfil dos portais.
export const MAX_PHOTO = 300 * 1024;

/** O tipo pela assinatura dos bytes, nunca pelo que o navegador declara. @param {Buffer} bytes */
export const imageType = bytes => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? 'image/jpeg'
  : bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'image/png'
    : bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : '';

/** Uma foto enviada como data URL, ou o motivo da recusa. @returns {{ bytes: Buffer, type: string, problem: string }} */
export function readPhoto(data) {
  const encoded = /^data:image\/[a-z+.-]+;base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(data || ''))?.[1];
  const bytes = encoded ? Buffer.from(encoded, 'base64') : Buffer.alloc(0), type = imageType(bytes);
  return { bytes, type, problem: !type ? 'Envie uma foto JPEG, PNG ou WebP.' : bytes.length > MAX_PHOTO ? 'A foto passa de 300 KB.' : '' };
}
