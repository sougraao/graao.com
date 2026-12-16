// Prazo de guarda dos áudios do Sotaque no bucket privado: o R2 apaga sozinho os áudios das pessoas
// (aluno/) depois de 90 dias e os do tutor (tutor/) depois de 30, como diz a Política de Privacidade.
// Rode uma vez, depois de criar o bucket (e de novo se os prazos mudarem):
//
//   node --env-file=.env.local scripts/sotaque-r2-ciclo.mjs
//
// Precisa de R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY e SOTAQUE_R2_BUCKET.
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { signHeaders } from '../r2-storage.mjs';

export const RULES = [['aluno/', 90], ['tutor/', 30]];

/** O XML de PutBucketLifecycleConfiguration com uma regra por prefixo. */
export const lifecycleXml = (rules = RULES) => '<?xml version="1.0" encoding="UTF-8"?>'
  + '<LifecycleConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">'
  + rules.map(([prefix, days]) => `<Rule><ID>sotaque-${prefix.replace(/\/$/, '')}-${days}d</ID><Filter><Prefix>${prefix}</Prefix></Filter>`
    + `<Status>Enabled</Status><Expiration><Days>${days}</Days></Expiration></Rule>`).join('')
  + '</LifecycleConfiguration>';

/** Grava as regras no bucket pela API S3 do R2. */
export async function applyLifecycle({ accountId, accessKeyId, secretAccessKey, bucket, jurisdiction = '', request = fetch, date = new Date() }) {
  if (!/^[a-f0-9]{32}$/.test(accountId || '') || !accessKeyId || !secretAccessKey || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket || '')) {
    throw new Error('Defina R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY e SOTAQUE_R2_BUCKET.');
  }
  const host = `${accountId}${jurisdiction ? `.${jurisdiction}` : ''}.r2.cloudflarestorage.com`, path = `/${bucket}`, body = lifecycleXml();
  const headers = signHeaders({ accessKeyId, secretAccessKey, date, method: 'PUT', host, path, query: { lifecycle: '' },
    headers: { 'content-type': 'application/xml', 'content-md5': createHash('md5').update(body).digest('base64') },
    payloadHash: createHash('sha256').update(body).digest('hex') });
  const response = await request(`https://${host}${path}?lifecycle=`, { method: 'PUT', headers, body, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`O R2 recusou as regras (HTTP ${response.status}).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  try {
    await applyLifecycle({ accountId: env.R2_ACCOUNT_ID, accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      bucket: env.SOTAQUE_R2_BUCKET, jurisdiction: env.R2_JURISDICTION || '' });
    console.log(`Ciclo de vida do bucket ${env.SOTAQUE_R2_BUCKET}: ${RULES.map(([prefix, days]) => `${prefix} ${days} dias`).join(', ')}.`);
  } catch (problem) {
    console.error(problem.message);
    process.exitCode = 1;
  }
}
