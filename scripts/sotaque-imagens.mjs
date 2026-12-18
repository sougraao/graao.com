// Gera, uma vez, as imagens próprias do nivelamento do Sotaque (sotaque/content/imagens/*.jpg) a partir das cenas de
// sotaque/content/placement.mjs. Depois de gerar, confira cada imagem à vista: sem texto escrito, sem marca e sem rosto
// de pessoa real reconhecível. Então commite os arquivos.
//
//   OPENAI_API_KEY=... node scripts/sotaque-imagens.mjs            (gera só as que faltam)
//   OPENAI_API_KEY=... node scripts/sotaque-imagens.mjs --todas    (gera de novo todas)
//
// Não usa generateImage de openai-media.mjs: ele pede gpt-image-1 em WebP, e o WhatsApp e este nivelamento usam JPEG.
// O modelo vem de SOTAQUE_MODELO_IMAGEM; o padrão é um dos substitutos indicados pela OpenAI em 15/12/2026.
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { SCENES } from '../sotaque/content/placement.mjs';

const apiKey = process.env.OPENAI_API_KEY;
const model = process.env.SOTAQUE_MODELO_IMAGEM || 'gpt-image-2.6-flare';
const all = process.argv.includes('--todas');
const folder = new URL('../sotaque/content/imagens/', import.meta.url);

if (!apiKey) {
  console.error('Defina OPENAI_API_KEY para gerar as imagens.');
  process.exit(1);
}
await mkdir(folder, { recursive: true });

for (const scene of SCENES) {
  const target = new URL(scene.file, folder);
  if (existsSync(target) && !all) { console.log(`${scene.file}: já existe`); continue; }
  const prompt = `${scene.caption_en} Warm, natural documentary photo style, daylight, everyday Brazilian-looking setting. `
    + 'No written text, signs, letters, logos or brand names anywhere. People seen from a distance or from behind, '
    + 'no recognizable faces, no celebrities.';
  const response = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, prompt, n: 1, size: '1536x1024', quality: 'medium', output_format: 'jpeg', output_compression: 80 }),
    signal: AbortSignal.timeout(180000),
  });
  const result = await response.json().catch(() => null);
  const b64 = result?.data?.[0]?.b64_json;
  if (!response.ok || !b64) {
    console.error(`${scene.file}: falhou (${response.status}) ${String(result?.error?.message || '').slice(0, 200)}`);
    process.exitCode = 1;
    continue;
  }
  await writeFile(target, Buffer.from(b64, 'base64'));
  console.log(`${scene.file}: gerada com ${model}`);
}
