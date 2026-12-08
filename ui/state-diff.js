// Respostas das ações só com o que mudou. A cada ação a tela manda a impressão digital de cada parte do estado que tem
// em mãos (stateMarks, calculada na hora do clique, então pega até o que a própria tela mudou); o servidor devolve só
// as partes cuja impressão não bate com a dele, inclusive o que outra pessoa mudou (stateChanges), e a tela junta
// (mergeState). Antes, cada clique trazia a subconta inteira, com o conteúdo dos arquivos que não estão no R2.
// Usado pela tela (ui/app.js) e pelo servidor (routes/action.mjs): o cálculo tem de ser o mesmo dos dois lados.

/** cyrb53: impressão de 53 bits de um texto, igual no navegador e no Node. */
export function hashText(text) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** A impressão de um valor como ele viaja em JSON. */
export const markOf = value => hashText(JSON.stringify(value) ?? '');

/** Uma impressão por parte do estado (as chaves do topo). */
export function stateMarks(state) {
  const marks = {};
  for (const [key, value] of Object.entries(state || {})) marks[key] = markOf(value);
  return marks;
}

const MAX_MARKS = 1000;
/** As impressões mandadas pela tela, ou null se não vieram (ou não fazem sentido): aí vai o estado inteiro, como antes. */
export function readMarks(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > MAX_MARKS || entries.some(([key, mark]) => key.length > 100 || typeof mark !== 'string' || mark.length > 20)) return null;
  return Object.fromEntries(entries);
}

/** Do estado do servidor, só as partes que a tela não tem iguais; `drop`, as que a tela tem e o servidor não manda mais. */
export function stateChanges(state, marks) {
  const changes = {};
  for (const [key, value] of Object.entries(state)) if (marks[key] !== markOf(value)) changes[key] = value;
  const drop = Object.keys(marks).filter(key => !Object.hasOwn(state, key));
  return { changes, drop };
}

/** O estado da tela com as partes novas. */
export function mergeState(state, changes, drop = []) {
  const next = { ...state, ...changes };
  for (const key of drop) delete next[key];
  return next;
}
