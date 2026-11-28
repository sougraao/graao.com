// Monta o script pós-instalação da Hostinger: grava esta pasta em /opt/wuzapi e roda o install.sh.
// Assim a VPS sai da reinstalação já com o WuzAPI no ar. Não leva nenhum segredo: as chaves nascem na VPS.
//
//   node deploy/wuzapi/gerar-post-install.mjs whatsapp.seudominio.com.br > post-install.sh
//   hostinger vps post-install-scripts create --name wuzapi --content "$(cat post-install.sh)"
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const domain = String(process.argv[2] || '').trim().toLowerCase();
if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) {
  console.error('uso: node deploy/wuzapi/gerar-post-install.mjs whatsapp.seudominio.com.br');
  process.exit(2);
}

const here = dirname(fileURLToPath(import.meta.url));
const FILES = ['docker-compose.yml', 'Caddyfile', '.env.example', '.gitignore', 'install.sh', 'maintenance.sh', 'guard-vps.sh'];
const lines = [
  '#!/usr/bin/env bash',
  '# Gerado por deploy/wuzapi/gerar-post-install.mjs. Saída em /post_install.log.',
  'set -euo pipefail',
  'mkdir -p /opt/wuzapi',
  'cd /opt/wuzapi'
];
for (const name of FILES) {
  // base64 evita qualquer problema de aspas, $ ou fim de linha dentro dos arquivos.
  const body = readFileSync(join(here, name), 'utf8').replace(/\r\n/g, '\n');
  lines.push(`echo '${Buffer.from(body).toString('base64')}' | base64 -d > '${name}'`);
}
lines.push('chmod +x ./*.sh', `bash ./install.sh '${domain}'`, '');
const script = lines.join('\n');
// A Hostinger aceita até 48 KB.
if (Buffer.byteLength(script) > 48 * 1024) {
  console.error(`o script ficou com ${Buffer.byteLength(script)} bytes; a Hostinger aceita até 48 KB.`);
  process.exit(1);
}
process.stdout.write(script);
