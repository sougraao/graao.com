// Banco da rede social em memória (PGlite), com a migração e as permissões de verdade. Serve aos testes e à prévia local.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { redeError } from '../../rede/db.mjs';

const folder = new URL('../../supabase/', import.meta.url);
const key = 'a'.repeat(64);
const sotaqueKey = 'b'.repeat(64); // a chave própria do worker do Sotaque (x-go-sotaque-key)
const sha = text => createHash('sha256').update(text).digest('hex');

async function build() {
  const pg = new PGlite();
  await pg.exec('create role anon; create role authenticated; create role service_role;');
  for (const file of (await readdir(new URL('migrations/', folder))).filter(name => /_go_(rede|sotaque)[_.]/.test(name)).sort()) {
    await pg.exec(await readFile(new URL('migrations/' + file, folder), 'utf8'));
  }
  for (const name of ['provision-rede.sql', 'provision-sotaque.sql']) {
    const provision = await readFile(new URL(name, folder), 'utf8');
    await pg.exec(provision.replaceAll('GO_STORAGE_KEY_SHA256', sha(key)).replaceAll('GO_SOTAQUE_KEY_SHA256', sha(sotaqueKey)));
  }
  const image = await pg.dumpDataDir('none');
  await pg.close();
  return image;
}
let image; // criar do zero leva 2 s; copiar, 0,3 s

// Outros testes do mesmo processo deixam um window falso, e o PGlite passa a se achar no navegador.
async function outsideBrowser(start) {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'window');
  delete globalThis.window;
  try { return await start(); }
  finally { if (before) Object.defineProperty(globalThis, 'window', before); }
}

export async function createTestRedeDb() {
  const pg = await outsideBrowser(async () => {
    image ||= await build();
    const copy = new PGlite({ loadDataDir: image });
    await copy.waitReady;
    return copy;
  });
  const caller = headers => ({
    async rpc(name, args = {}) {
      const names = Object.keys(args);
      const list = names.map((arg, index) => `${arg} => $${index + 1}`).join(', ');
      try {
        return await pg.transaction(async tx => {
          await tx.exec('set local role anon');
          await tx.query("select set_config('request.headers', $1, true)", [JSON.stringify(headers)]);
          const { rows } = await tx.query(`select public.${name}(${list}) as value`, names.map(arg => args[arg]));
          return rows[0].value === '' ? null : rows[0].value;
        });
      } catch (error) { throw redeError(error.code, error.message); }
    },
  });
  /** SQL livre no papel anon, com os cabeçalhos dados: o que um cliente da Data API conseguiria ler. */
  const asAnon = headers => async (text, params) => pg.transaction(async tx => {
    await tx.exec('set local role anon');
    await tx.query("select set_config('request.headers', $1, true)", [JSON.stringify(headers)]);
    return (await tx.query(text, params)).rows;
  });
  return {
    ...caller({ 'x-go-storage-key': key }),
    withoutKey: caller({}),
    withSotaqueKey: { ...caller({ 'x-go-sotaque-key': sotaqueKey }), sql: asAnon({ 'x-go-sotaque-key': sotaqueKey }) },
    anonSql: asAnon({}),
    sql: async (text, params) => (await pg.query(text, params)).rows,
    close: () => pg.close(),
  };
}

/** Um convite do lote inicial (sem dono). Devolve o código. */
export async function founderCode(db) {
  const [{ code }] = await db.sql('insert into public.go_rede_invites (code) values (public.go_rede_code()) returning code');
  return code;
}
